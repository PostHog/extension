import { MakeLogicType, actions, kea, path, props, reducers, selectors } from 'kea'
import type { PostHog } from 'posthog-js/dist/module'

import { ToolbarProject, toolbarAppPath } from '~/lib/toolbar/toolbarProject'

import { joinWithUiHost } from './uiHost'

export interface ToolbarConfigProps {
    uiHost: string
    project: ToolbarProject
    dataAttributes: string[]
    /** Null when the page has no `window.posthog`. */
    posthog: PostHog | null
}

export interface toolbarConfigLogicValues {
    dataAttributes: string[]
    isAuthenticated: boolean
    wasRequestDenied: boolean
    posthog: PostHog | null
    project: ToolbarProject | null
    props: ToolbarConfigProps
    uiHost: string
}

export interface toolbarConfigLogicActions {
    setProject: (project: ToolbarProject) => {
        project: ToolbarProject
    }
    requestDenied: () => {
        value: true
    }
    tokenExpired: () => {
        value: true
    }
}

export interface toolbarConfigLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        dataAttributes: (props: ToolbarConfigProps) => string[]
        isAuthenticated: (project: ToolbarProject | null) => boolean
        posthog: (props: ToolbarConfigProps) => PostHog | null
        uiHost: (props: ToolbarConfigProps) => string
    }
}

export type toolbarConfigLogicType = MakeLogicType<
    toolbarConfigLogicValues,
    toolbarConfigLogicActions,
    ToolbarConfigProps,
    toolbarConfigLogicMeta
>

/** The session of the page tools. The background worker holds its tokens. */
export const toolbarConfigLogic = kea<toolbarConfigLogicType>([
    path(['toolbar', 'toolbarConfigLogic']),
    props({} as ToolbarConfigProps),
    actions({
        setProject: (project: ToolbarProject) => ({ project }),
        /** The session is fine, but the person may not do this in the project. */
        requestDenied: true,
        /** PostHog no longer accepts the session, so the panel asks the person to sign in again. */
        tokenExpired: true,
    }),
    reducers(({ props }) => ({
        // A copy of the props lets other logics connect to this one without them.
        props: [props],
        project: [
            (props.project ?? null) as ToolbarProject | null,
            { setProject: (_, { project }) => project, tokenExpired: () => null },
        ],
        // Many requests load data that the person didn't ask for, so nothing else would explain what's missing.
        wasRequestDenied: [false, { requestDenied: () => true }],
    })),
    selectors({
        posthog: [(s) => [s.props], (props: ToolbarConfigProps): PostHog | null => props.posthog ?? null],
        uiHost: [(s) => [s.props], (props: ToolbarConfigProps): string => props.uiHost],
        dataAttributes: [(s) => [s.props], (props: ToolbarConfigProps): string[] => props.dataAttributes ?? []],
        isAuthenticated: [(s) => [s.project], (project: ToolbarProject | null): boolean => project !== null],
    }),
])

/** A link to the PostHog app, in the project the page tools are signed in to. */
export function toolbarAppUrl(path: string): string {
    const values = toolbarConfigLogic.findMounted()?.values
    return joinWithUiHost(values?.uiHost ?? window.location.origin, toolbarAppPath(values?.project ?? null, path))
}
