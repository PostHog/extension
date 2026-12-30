import { MakeLogicType, actions, connect, kea, listeners, path } from 'kea'
import type { PostHog } from 'posthog-js'

import { sessionLogic } from '~/lib/sessionLogic'
import type { PageWebVitalsState } from '~/messaging/pageProtocol'

import { webVitalsLogic } from './webVitalsLogic'

export type PageWebVitalsCommand = { type: 'reload-web-vitals' }

const NO_WEB_VITALS = { LCP: undefined, FCP: undefined, CLS: undefined, INP: undefined }

let lastPageState: PageWebVitalsState | null = null

export interface pageWebVitalsLogicValues {
    posthog: PostHog | null // sessionLogic
}

export interface pageWebVitalsLogicActions {
    openWebVitals: () => {
        value: true
    }
    reloadWebVitals: () => {
        value: true
    }
}

export type pageWebVitalsLogicType = MakeLogicType<pageWebVitalsLogicValues, pageWebVitalsLogicActions>

/** Runs in the content script. The web vitals logic mounts the first time the user opens the tool. */
export const pageWebVitalsLogic = kea<pageWebVitalsLogicType>([
    path(['toolbar', 'extension', 'extensionPageWebVitalsLogic']),
    connect(() => ({
        values: [sessionLogic, ['posthog']],
    })),
    actions({
        openWebVitals: true,
        reloadWebVitals: true,
    }),
    listeners(() => ({
        openWebVitals: () => {
            if (!webVitalsLogic.findMounted()) {
                webVitalsLogic.mount()
            }
        },
        reloadWebVitals: () => {
            webVitalsLogic.findMounted()?.actions.getWebVitals()
        },
    })),
])

/** Keeps the previous object while nothing changed, so the host doesn't post the slice again. */
export function getPageWebVitalsState(posthog: PostHog | null): PageWebVitalsState {
    const webVitals = webVitalsLogic.findMounted()?.values
    const next: PageWebVitalsState = {
        autocaptureEnabled: !!posthog?.webVitalsAutocapture?.isEnabled,
        pathname: window.location.pathname,
        localWebVitals: webVitals?.localWebVitals ?? NO_WEB_VITALS,
        remoteWebVitals: webVitals?.remoteWebVitals ?? NO_WEB_VITALS,
    }
    const unchanged =
        lastPageState &&
        (Object.keys(next) as (keyof PageWebVitalsState)[]).every((key) => lastPageState?.[key] === next[key])
    lastPageState = unchanged ? lastPageState : next
    return lastPageState as PageWebVitalsState
}
