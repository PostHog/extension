import posthog from 'posthog-js'
import { useEffect, useState } from 'react'

import { FeatureFlagKey } from './constants'

// PostHog's own project. The key is public, and it can only send events.
const API_KEY = 'sTMFPsFhdP1Ssg'
const API_HOST = 'https://internal-cf.posthog.com'

// The only switch for usage data. posthog-js keeps its own opt-in in `localStorage`, which in the page tools belongs to
// the website, so it can't decide here.
let isSending = false

export const isUsageDataSending = (): boolean => isSending

const initResult = posthog.init(
    API_KEY,
    {
        api_host: API_HOST,
        opt_out_capturing_by_default: true,
        before_send: (event) => (isSending ? event : null),
        persistence: 'memory', // We don't want to persist anything, all events are in-memory
        persistence_name: `${API_KEY}_extension`, // We don't need this but it ensures we don't accidentally mess with the standard persistence
        bootstrap: {
            featureFlags: {},
        },
        // Keeps posthog-js from loading its settings, which it does right after this. The panel turns requests on.
        loaded: (instance) => instance.set_config({ advanced_disable_flags: true }),
        // The panel loads the flags when it knows who is using it. The page tools never read them.
        advanced_disable_feature_flags_on_first_load: true,
        remote_config_refresh_interval_ms: 0,
        autocapture: false,
        // The page tools run in other sites' pages and must not install global exception handlers.
        capture_exceptions: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_surveys: true,
        disable_scroll_properties: true,
        disable_product_tours: true,
        disable_session_recording: true,
        // Manifest V3 forbids remote code in an extension, and the Chrome Web Store rejects it.
        disable_external_dependency_loading: true,
        // Left unset, these fall back to remote config, which would capture clicks and web vitals of the host page.
        capture_heatmaps: false,
        capture_dead_clicks: false,
        capture_performance: false,
        // Sites put private data after the `#`.
        disable_capture_url_hashes: true,
        // A request that fails after sharing was turned off would wait for a retry. posthog-js queues it after this call.
        on_request_error: () =>
            queueMicrotask(() => {
                if (!isSending) {
                    dropQueuedEvents()
                }
            }),
        // The logs extension wraps the global console when remote config enables console capture,
        // and a local config cannot turn that off. Leave it out so the host page's console stays its own.
        __extensionClasses: { logs: undefined },
    },
    'ph_extension_internal'
)
if (!initResult) {
    throw new Error('Failed to start posthog-js for the usage data')
}

export const internalPosthog = initResult

/** Until this is called with `true`, posthog-js sends nothing at all. */
export function setUsageDataSending(allowed: boolean): void {
    isSending = allowed
    internalPosthog.set_config({ advanced_disable_flags: !allowed })

    if (allowed) {
        internalPosthog.opt_in_capturing()
    } else {
        internalPosthog.opt_out_capturing()
        dropQueuedEvents()
    }
}

/**
 * Opting out only stops new events. posthog-js still sends the ones that wait for their batch or for a retry, and it
 * has no call that drops them. It empties both queues when the page closes, and discards every request until it's
 * loaded, so together these drop the events.
 */
function dropQueuedEvents(): void {
    internalPosthog.__loaded = false
    try {
        internalPosthog._handle_unload()
    } finally {
        internalPosthog.__loaded = true
    }

    // The page stays open, so posthog-js has to listen for the network again.
    window.dispatchEvent(new Event('pageshow'))
}

/** Capture an exception with a required tag that says where it happened. */
export function captureException(
    error: unknown,
    context: string,
    additionalProperties?: Record<string, unknown>
): void {
    internalPosthog.captureException(error, {
        // pinned: analytics property, saved error tracking filters use it
        toolbar_context: context,
        ...additionalProperties,
    })
}

export const useFeatureFlag = (flag: FeatureFlagKey, match?: string): boolean => {
    const [flagValue, setFlagValue] = useState<boolean | string | undefined>(() => internalPosthog.getFeatureFlag(flag))

    useEffect(() => {
        return internalPosthog.onFeatureFlags(() => setFlagValue(internalPosthog.getFeatureFlag(flag)))
    }, [flag, match])

    if (match) {
        return flagValue === match
    }

    return !!flagValue
}
