import { MakeLogicType, actions, connect, kea, listeners, path } from 'kea'
import type { PostHog } from 'posthog-js'

import type { PageToolbarWebVitalsState } from '~/messaging/pageToolbarBridge'
import { toolbarConfigLogic } from '~/shared/toolbarConfigLogic'
import { webVitalsToolbarLogic } from '~/shared/web-vitals/webVitalsToolbarLogic'

export type PageWebVitalsCommand = { type: 'reload-web-vitals' }

const NO_WEB_VITALS = { LCP: undefined, FCP: undefined, CLS: undefined, INP: undefined }

let lastPageState: PageToolbarWebVitalsState | null = null

export interface extensionPageWebVitalsLogicValues {
    posthog: PostHog | null // toolbarConfigLogic
}

export interface extensionPageWebVitalsLogicActions {
    openWebVitals: () => {
        value: true
    }
    reloadWebVitals: () => {
        value: true
    }
}

export type extensionPageWebVitalsLogicType = MakeLogicType<
    extensionPageWebVitalsLogicValues,
    extensionPageWebVitalsLogicActions
>

/** Runs in the content script. The toolbar's web vitals logic mounts the first time the user opens the tool. */
export const extensionPageWebVitalsLogic = kea<extensionPageWebVitalsLogicType>([
    path(['toolbar', 'extension', 'extensionPageWebVitalsLogic']),
    connect(() => ({
        values: [toolbarConfigLogic, ['posthog']],
    })),
    actions({
        openWebVitals: true,
        reloadWebVitals: true,
    }),
    listeners(() => ({
        openWebVitals: () => {
            if (!webVitalsToolbarLogic.findMounted()) {
                webVitalsToolbarLogic.mount()
            }
        },
        reloadWebVitals: () => {
            webVitalsToolbarLogic.findMounted()?.actions.getWebVitals()
        },
    })),
])

/** Keeps the previous object while nothing changed, so the host doesn't post the slice again. */
export function getPageWebVitalsState(posthog: PostHog | null): PageToolbarWebVitalsState {
    const webVitals = webVitalsToolbarLogic.findMounted()?.values
    const next: PageToolbarWebVitalsState = {
        autocaptureEnabled: !!posthog?.webVitalsAutocapture?.isEnabled,
        pathname: window.location.pathname,
        localWebVitals: webVitals?.localWebVitals ?? NO_WEB_VITALS,
        remoteWebVitals: webVitals?.remoteWebVitals ?? NO_WEB_VITALS,
    }
    const unchanged =
        lastPageState &&
        (Object.keys(next) as (keyof PageToolbarWebVitalsState)[]).every((key) => lastPageState?.[key] === next[key])
    lastPageState = unchanged ? lastPageState : next
    return lastPageState as PageToolbarWebVitalsState
}
