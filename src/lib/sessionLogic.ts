import { MakeLogicType, actions, kea, path, props, reducers, selectors } from 'kea'
import type { PostHog } from 'posthog-js/dist/module'

import { Project, projectAppPath } from './project'
import { joinWithUiHost } from './uiHost'

export interface SessionProps {
    uiHost: string
    project: Project
    dataAttributes: string[]
    /** Null when the page has no `window.posthog`. */
    posthog: PostHog | null
}

export interface sessionLogicValues {
    dataAttributes: string[]
    isAuthenticated: boolean
    wasRequestDenied: boolean
    posthog: PostHog | null
    project: Project | null
    props: SessionProps
    uiHost: string
}

export interface sessionLogicActions {
    setProject: (project: Project) => {
        project: Project
    }
    requestDenied: () => {
        value: true
    }
    tokenExpired: () => {
        value: true
    }
}

export interface sessionLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        dataAttributes: (props: SessionProps) => string[]
        isAuthenticated: (project: Project | null) => boolean
        posthog: (props: SessionProps) => PostHog | null
        uiHost: (props: SessionProps) => string
    }
}

export type sessionLogicType = MakeLogicType<sessionLogicValues, sessionLogicActions, SessionProps, sessionLogicMeta>

/** The session of the page tools. The background worker holds its tokens. */
export const sessionLogic = kea<sessionLogicType>([
    path(['toolbar', 'toolbarConfigLogic']),
    props({} as SessionProps),
    actions({
        setProject: (project: Project) => ({ project }),
        /** The session is fine, but the person may not do this in the project. */
        requestDenied: true,
        /** PostHog no longer accepts the session, so the panel asks the person to sign in again. */
        tokenExpired: true,
    }),
    reducers(({ props }) => ({
        // A copy of the props lets other logics connect to this one without them.
        props: [props],
        project: [
            (props.project ?? null) as Project | null,
            { setProject: (_, { project }) => project, tokenExpired: () => null },
        ],
        // Many requests load data that the person didn't ask for, so nothing else would explain what's missing.
        wasRequestDenied: [false, { requestDenied: () => true }],
    })),
    selectors({
        posthog: [(s) => [s.props], (props: SessionProps): PostHog | null => props.posthog ?? null],
        uiHost: [(s) => [s.props], (props: SessionProps): string => props.uiHost],
        dataAttributes: [(s) => [s.props], (props: SessionProps): string[] => props.dataAttributes ?? []],
        isAuthenticated: [(s) => [s.project], (project: Project | null): boolean => project !== null],
    }),
])

/** A link to the PostHog app, in the project the page tools are signed in to. */
export function appUrl(path: string): string {
    const values = sessionLogic.findMounted()?.values
    return joinWithUiHost(values?.uiHost ?? window.location.origin, projectAppPath(values?.project ?? null, path))
}
