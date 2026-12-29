import { MakeLogicType, actions, afterMount, kea, listeners, path, reducers, selectors } from 'kea'
import { loaders } from 'kea-loaders'
import { subscriptions } from 'kea-subscriptions'

import { disconnectProject, fetchPanelContext, selectProject } from '~/browser/backgroundClient'
import {
    getActiveTab,
    getStoredUiHost,
    hasHostPermission,
    onActiveTabChange,
    openTab,
    requestHostPermission,
    setStoredUiHost,
} from '~/browser/extensionBrowser'
import { onSessionEnd } from '~/browser/sessionEnd'
import { type SiteAccess, getSiteAccess, requestSitePermission } from '~/browser/siteAccess'
import { isUsageDataAllowed, onUsageDataConsentChange } from '~/browser/usageDataConsent'
import type { ExtensionFeatureKey } from '~/components/panel/extensionPageTools'
import { type ToolbarProject, toolbarAppPath } from '~/lib/toolbar/toolbarProject'
import type { ConnectedProject, PanelContext, PanelContextResponse } from '~/messaging/backgroundMessages'
import { setUsageDataSending, toolbarPosthogJS } from '~/shared/toolbarPosthogJS'
import { canonicalizeUiHost, joinWithUiHost } from '~/shared/uiHost'
import type { ToolbarEntitlements } from '~/types'

import { ExtensionPanelState, getExtensionPanelState, openableAuthorizedUrls } from './extensionPanelState'

const DEFAULT_UI_HOST = 'https://us.posthog.com'

// The project setting's default, used until the project loads.
const DEFAULT_DATA_ATTRIBUTES = ['data-attr']

const REFRESH_ON_TAB_CHANGE_MS = 30 * 1000

const RECHECK_ON_TAB_CHANGE: ExtensionPanelState['kind'][] = [
    'unsupported-posthog',
    'no-toolbar-access',
    'unauthorized-url',
    'posthog-app',
    'error',
]

// States the user may fix with the project or host settings, for example by choosing the other cloud region first.
const OPEN_SETTINGS_IN: ExtensionPanelState['kind'][] = [
    'host-permission-needed',
    'not-connected',
    'unsupported-posthog',
    'no-toolbar-access',
    'error',
]

export interface extensionPanelLogicValues {
    connectedProjects: ConnectedProject[]
    context: PanelContext | null
    contextResets: number
    currentTeamId: number | null
    dataAttributes: string[]
    entitlements: ToolbarEntitlements | null
    hostPermission: boolean | null
    openableAuthorizedUrls: string[]
    panelContext: PanelContextResponse | null
    panelContextLoading: boolean
    panelState: ExtensionPanelState
    project: ToolbarProject | null
    projectName: string
    projectUrl: (path: string) => string
    settingsExpanded: boolean
    settingsNeeded: boolean
    siteAccess: SiteAccess | null
    tabId: number | null
    tabUrl: string | null | undefined
    uiHost: string
    usageDataAllowed: boolean
}

export interface extensionPanelLogicActions {
    loadSiteAccess: () => {
        value: true
    }
    disconnectProject: (teamId: number) => {
        teamId: number
    }
    loadPanelContext: () => any
    loadPanelContextFailure: (
        error: string,
        errorObject?: any
    ) => {
        error: string
        errorObject?: any
    }
    loadPanelContextSuccess: (
        panelContext: PanelContextResponse | null,
        payload?: any
    ) => {
        panelContext: PanelContextResponse | null
        payload?: any
    }
    openAuthorizedUrl: (url: string) => {
        url: string
    }
    openFeature: (
        feature: ExtensionFeatureKey,
        path: string
    ) => {
        feature: ExtensionFeatureKey
        path: string
    }
    openProjectPath: (path: string) => {
        path: string
    }
    requestHostPermission: () => {
        value: true
    }
    requestSitePermission: () => {
        value: true
    }
    retry: () => {
        value: true
    }
    setHostPermission: (granted: boolean) => {
        granted: boolean
    }
    setSettingsExpanded: (expanded: boolean) => {
        expanded: boolean
    }
    setSiteAccess: (siteAccess: SiteAccess) => {
        siteAccess: SiteAccess
    }
    setTab: (
        tabId: number | null,
        tabUrl: string | null
    ) => {
        tabId: number | null
        tabUrl: string | null
    }
    setUiHost: (uiHost: string) => {
        uiHost: string
    }
    setUsageDataAllowed: (allowed: boolean) => {
        allowed: boolean
    }
    switchProject: (teamId: number) => {
        teamId: number
    }
}

export interface extensionPanelLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        connectedProjects: (panelContext: PanelContextResponse | null) => ConnectedProject[]
        currentTeamId: (panelContext: PanelContextResponse | null) => number | null
        context: (panelContext: PanelContextResponse | null) => PanelContext | null
        project: (context: PanelContext | null) => ToolbarProject | null
        projectName: (context: PanelContext | null) => string
        projectUrl: (uiHost: string, project: ToolbarProject | null) => (path: string) => string
        dataAttributes: (context: PanelContext | null) => string[]
        entitlements: (context: PanelContext | null) => ToolbarEntitlements | null
        panelState: (
            tabUrl: string | null | undefined,
            uiHost: string,
            hostPermission: boolean | null,
            panelContext: PanelContextResponse | null,
            siteAccess: SiteAccess | null
        ) => ExtensionPanelState
        settingsNeeded: (panelState: ExtensionPanelState) => boolean
        openableAuthorizedUrls: (context: PanelContext | null) => string[]
    }
}

export type extensionPanelLogicType = MakeLogicType<
    extensionPanelLogicValues,
    extensionPanelLogicActions,
    Record<string, any>,
    extensionPanelLogicMeta
>

export const extensionPanelLogic = kea<extensionPanelLogicType>([
    path(['toolbar', 'extension', 'extensionPanelLogic']),
    actions({
        setTab: (tabId: number | null, tabUrl: string | null) => ({ tabId, tabUrl }),
        setUiHost: (uiHost: string) => ({ uiHost }),
        setUsageDataAllowed: (allowed: boolean) => ({ allowed }),
        setHostPermission: (granted: boolean) => ({ granted }),
        requestHostPermission: true,
        setSiteAccess: (siteAccess: SiteAccess) => ({ siteAccess }),
        loadSiteAccess: true,
        requestSitePermission: true,
        switchProject: (teamId: number) => ({ teamId }),
        disconnectProject: (teamId: number) => ({ teamId }),
        openProjectPath: (path: string) => ({ path }),
        openAuthorizedUrl: (url: string) => ({ url }),
        openFeature: (feature: ExtensionFeatureKey, path: string) => ({ feature, path }),
        retry: true,
        setSettingsExpanded: (expanded: boolean) => ({ expanded }),
    }),
    reducers({
        tabId: [null as number | null, { setTab: (_, { tabId }) => tabId }],
        tabUrl: [undefined as string | null | undefined, { setTab: (_, { tabUrl }) => tabUrl }],
        uiHost: [DEFAULT_UI_HOST as string, { setUiHost: (_, { uiHost }) => uiHost }],
        usageDataAllowed: [false, { setUsageDataAllowed: (_, { allowed }) => allowed }],
        hostPermission: [
            null as boolean | null,
            { setUiHost: () => null, setHostPermission: (_, { granted }) => granted },
        ],
        contextResets: [
            0,
            {
                setUiHost: (resets) => resets + 1,
                switchProject: (resets) => resets + 1,
                disconnectProject: (resets) => resets + 1,
            },
        ],
        settingsExpanded: [false, { setSettingsExpanded: (_, { expanded }) => expanded }],
    }),
    loaders(({ values }) => ({
        panelContext: [
            null as PanelContextResponse | null,
            {
                loadPanelContext: async (_, breakpoint): Promise<PanelContextResponse | null> => {
                    const { contextResets } = values
                    const response = await fetchPanelContext(values.uiHost).catch((): PanelContextResponse => ({
                        status: 'error',
                        currentTeamId: null,
                        projects: [],
                    }))
                    breakpoint()
                    // Another host or project can come before the request for it, or without one.
                    return contextResets === values.contextResets ? response : values.panelContext
                },
            },
        ],
    })),
    reducers({
        siteAccess: [
            null as SiteAccess | null,
            {
                setSiteAccess: (_, { siteAccess }) => siteAccess,
                setUiHost: () => null,
                switchProject: () => null,
                disconnectProject: () => null,
                retry: () => null,
            },
        ],
        panelContext: {
            setUiHost: () => null,
            switchProject: () => null,
            disconnectProject: () => null,
            retry: () => null,
        },
    }),
    selectors({
        connectedProjects: [
            (s) => [s.panelContext],
            (panelContext: PanelContextResponse | null): ConnectedProject[] => panelContext?.projects ?? [],
        ],
        currentTeamId: [
            (s) => [s.panelContext],
            (panelContext: PanelContextResponse | null): number | null => panelContext?.currentTeamId ?? null,
        ],
        context: [
            (s) => [s.panelContext],
            (panelContext: PanelContextResponse | null): PanelContext | null =>
                panelContext?.status === 'connected' ? panelContext.context : null,
        ],
        project: [
            (s) => [s.context],
            (context: PanelContext | null): ToolbarProject | null =>
                context && { teamId: context.project.teamId, projectId: context.project.projectId },
        ],
        projectName: [
            (s) => [s.context],
            (context: PanelContext | null): string => context?.project.name ?? 'this project',
        ],
        projectUrl: [
            (s) => [s.uiHost, s.project],
            (uiHost: string, project: ToolbarProject | null) =>
                (path: string): string =>
                    joinWithUiHost(uiHost, toolbarAppPath(project, path)),
        ],
        dataAttributes: [
            (s) => [s.context],
            (context: PanelContext | null): string[] => context?.dataAttributes ?? DEFAULT_DATA_ATTRIBUTES,
        ],
        entitlements: [
            (s) => [s.context],
            (context: PanelContext | null): ToolbarEntitlements | null => context?.entitlements ?? null,
        ],
        panelState: [
            (s) => [s.tabUrl, s.uiHost, s.hostPermission, s.panelContext, s.siteAccess],
            (
                tabUrl: string | null | undefined,
                uiHost: string,
                hostPermission: boolean | null,
                panelContext: PanelContextResponse | null,
                siteAccess: SiteAccess | null
            ): ExtensionPanelState =>
                getExtensionPanelState({ tabUrl, uiHost, hostPermission, context: panelContext, siteAccess }),
        ],
        settingsNeeded: [
            (s) => [s.panelState],
            (panelState: ExtensionPanelState): boolean => OPEN_SETTINGS_IN.includes(panelState.kind),
        ],
        openableAuthorizedUrls: [
            (s) => [s.context],
            (context: PanelContext | null): string[] => openableAuthorizedUrls(context?.authorizedUrls ?? []),
        ],
    }),
    listeners(({ actions, values, cache }) => ({
        setUsageDataAllowed: ({ allowed }) => {
            setUsageDataSending(allowed)
            if (allowed && values.context?.distinctId) {
                toolbarPosthogJS.identify(values.context.distinctId)
            }
        },
        setUiHost: async ({ uiHost }, breakpoint) => {
            void setStoredUiHost(uiHost)
            const granted = await hasHostPermission(uiHost)
            breakpoint()
            actions.setHostPermission(granted)
        },
        requestHostPermission: async () => {
            // No await before this call: the prompt needs the click's user gesture.
            const { uiHost } = values
            const granted = await requestHostPermission(uiHost)
            if (values.uiHost === uiHost) {
                actions.setHostPermission(granted)
            }
        },
        requestSitePermission: async () => {
            // No await before this call either.
            await requestSitePermission(values.siteAccess?.patterns ?? []).catch(() => undefined)
            const tab = await getActiveTab()
            // The browser says the tab's URL only now.
            actions.setTab(tab?.id ?? null, tab?.url ?? null)
            actions.loadSiteAccess()
        },
        loadSiteAccess: async (_, breakpoint) => {
            if (values.context) {
                const siteAccess = await getSiteAccess(values.context.authorizedUrls)
                breakpoint()
                actions.setSiteAccess(siteAccess)
            }
        },
        setHostPermission: ({ granted }) => {
            if (granted) {
                actions.loadPanelContext()
            }
        },
        retry: () => {
            if (values.hostPermission) {
                actions.loadPanelContext()
            }
        },
        setTab: () => {
            // The panel stays open while the user adds an authorized URL or gets access in another tab, so check again when the user comes back.
            if (RECHECK_ON_TAB_CHANGE.includes(values.panelState.kind)) {
                actions.retry()
                return
            }

            if (values.hostPermission && Date.now() - (cache.lastRefresh ?? 0) > REFRESH_ON_TAB_CHANGE_MS) {
                actions.loadPanelContext()
                if (values.usageDataAllowed) {
                    toolbarPosthogJS.reloadFeatureFlags()
                }
            }
        },
        loadPanelContext: () => {
            cache.lastRefresh = Date.now()
        },
        loadPanelContextSuccess: () => {
            if (values.context?.distinctId && values.usageDataAllowed) {
                // Evaluates rollout flags for this person, which sends the ID to PostHog.
                toolbarPosthogJS.identify(values.context.distinctId)
            }

            actions.loadSiteAccess()
        },
        switchProject: async ({ teamId }) => {
            const { uiHost } = values
            await selectProject({ uiHost, teamId }).catch(() => undefined)
            if (values.uiHost !== uiHost) {
                return
            }

            toolbarPosthogJS.capture('toolbar extension project switched')
            actions.loadPanelContext()
        },
        disconnectProject: async ({ teamId }) => {
            const { uiHost } = values
            await disconnectProject({ uiHost, teamId }).catch(() => undefined)
            if (values.uiHost !== uiHost) {
                return
            }

            toolbarPosthogJS.capture('toolbar extension project disconnected')
            actions.loadPanelContext()
        },
        openProjectPath: ({ path }) => {
            void openTab(values.projectUrl(path))
        },
        openAuthorizedUrl: ({ url }) => {
            toolbarPosthogJS.capture('toolbar extension authorized url opened', { panel_state: values.panelState.kind })
            // The panel follows one browser window, so it stays open and shows the new tab.
            void openTab(url)
        },
        openFeature: ({ feature, path }) => {
            toolbarPosthogJS.capture('toolbar extension feature opened', { feature })
            actions.openProjectPath(path)
        },
    })),
    subscriptions(({ actions }) => ({
        settingsNeeded: (settingsNeeded: boolean, previous: boolean | undefined) => {
            // Opens the settings when a problem starts and closes them when it ends, so the user can still toggle
            // them in between.
            if (settingsNeeded || previous) {
                actions.setSettingsExpanded(settingsNeeded)
            }
        },
        panelState: (panelState: ExtensionPanelState, previous: ExtensionPanelState | undefined) => {
            if (panelState.kind === 'checking' || panelState.kind === previous?.kind) {
                return
            }

            // pinned: analytics event name, renaming it breaks the extension adoption insights
            toolbarPosthogJS.capture('toolbar extension panel state', {
                state: panelState.kind,
                unsupported_reason: panelState.kind === 'unsupported-page' ? panelState.reason : undefined,
            })
        },
    })),
    afterMount(({ actions, values, cache }) => {
        // People look at their website while the panel is behind it, so the panel follows changes when it's hidden too.
        const always = { pauseOnPageHidden: false }
        cache.disposables.add(() => onUsageDataConsentChange(actions.setUsageDataAllowed), 'usageDataConsent', always)

        // The panel reports its first state once it knows the tab and the host, so the answer comes before both.
        const usageDataAnswer = isUsageDataAllowed().then(actions.setUsageDataAllowed, () =>
            actions.setUsageDataAllowed(false)
        )
        void usageDataAnswer
            .then(getStoredUiHost)
            .then((stored) => actions.setUiHost(canonicalizeUiHost(stored) ?? DEFAULT_UI_HOST))
        void usageDataAnswer.then(getActiveTab).then(
            (tab) => actions.setTab(tab?.id ?? null, tab?.url ?? null),
            () => actions.setTab(null, null)
        )
        cache.disposables.add(
            () => onActiveTabChange((tab) => actions.setTab(tab?.id ?? null, tab?.url ?? null)),
            'activeTab',
            always
        )
        cache.disposables.add(
            () =>
                onSessionEnd(({ uiHost, teamId }) => {
                    if (uiHost === values.uiHost && teamId === values.project?.teamId) {
                        actions.retry()
                    }
                }),
            'sessionEnd',
            always
        )
    }),
])
