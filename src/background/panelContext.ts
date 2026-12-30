import { extensionBrowser } from '~/browser/extensionApi'
import {
    PanelContext,
    PanelContextResponse,
    PanelContextResult,
    SIGN_IN_FINISHED_MESSAGE,
    SessionKey,
    SignInFinished,
    SignInFinishedMessage,
    SignInResponse,
} from '~/messaging/backgroundMessages'

import {
    forgetProject,
    getCurrentProject,
    listConnectedProjects,
    saveProjectName,
    setCurrentProject,
} from './connectedProjects'
import { type SignInResult, authorizedFetch, endSession, finishSignIn, signIn } from './session'
import type { PendingSignIn } from './signInWindow'

const REQUEST_TIMEOUT_MS = 5000

type Fields = Record<string, unknown>

/** Signs in to the project the person picks on the consent screen, and shows that project in the panel. */
export async function connectProject(uiHost: string): Promise<SignInResponse> {
    const result = await signIn(uiHost)
    return result.status === 'waiting' ? result : await showSignedInProject(uiHost, result)
}

/** Reports to every open panel, because the one that asked can be closed by now. */
export async function finishConnecting(signIn: PendingSignIn, callbackUrl: string | undefined): Promise<void> {
    const response = await showSignedInProject(signIn.uiHost, await finishSignIn(signIn, callbackUrl))
    await extensionBrowser.runtime
        .sendMessage({ type: SIGN_IN_FINISHED_MESSAGE, response } satisfies SignInFinishedMessage)
        .catch(() => undefined)
}

async function showSignedInProject(uiHost: string, result: SignInResult): Promise<SignInFinished> {
    if (result.status === 'failed') {
        return result
    }

    const key = { uiHost, teamId: result.teamId }
    const { status } = await requestContext(key)
    if (status === 'not-connected') {
        // PostHog refuses even a new token when the person has no access. The panel keeps the project it shows.
        return { status: 'failed', reason: 'no-access' }
    }

    await setCurrentProject(key)
    return { status: 'signed-in' }
}

/** Asks PostHog who is connected and to which project, with the token of the current project. */
export async function loadPanelContext(uiHost: string): Promise<PanelContextResponse> {
    const key = await getCurrentProject(uiHost)
    const result: PanelContextResult = key ? await requestContext(key) : { status: 'not-connected' }
    // The session can end during the request.
    const current = await getCurrentProject(uiHost)
    return { ...result, currentTeamId: current?.teamId ?? null, projects: await listConnectedProjects(uiHost) }
}

/** Deletes the project's tokens here and in PostHog. */
export async function disconnectProject(key: SessionKey): Promise<void> {
    await endSession(key)
    await forgetProject(key)
}

async function requestContext(key: SessionKey): Promise<PanelContextResult> {
    try {
        const url = new URL(`/api/projects/${key.teamId}/extension/context/`, key.uiHost)
        const result = await authorizedFetch(key, url, {}, REQUEST_TIMEOUT_MS)
        if (result.status !== 'response') {
            return { status: result.status === 'signed-out' ? 'not-connected' : 'error' }
        }

        const { response } = result
        if (response.status === 404) {
            return { status: 'unsupported' }
        }

        if (response.status === 403) {
            return { status: 'denied' }
        }

        const context = response.ok ? parseContext(await response.json(), key.teamId) : null
        if (!context) {
            return { status: 'error' }
        }

        await saveProjectName(key, context.project.name)
        return { status: 'connected', context }
    } catch {
        return { status: 'error' }
    }
}

const isStrings = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((item) => typeof item === 'string')

function parseContext(data: unknown, teamId: number): PanelContext | null {
    const { user, project, authorized_urls, data_attributes, entitlements } = (data ?? {}) as {
        [key: string]: Fields | undefined
    }
    if (
        !Number.isSafeInteger(project?.id) ||
        typeof project?.name !== 'string' ||
        !isStrings(authorized_urls) ||
        !isStrings(data_attributes)
    ) {
        return null
    }

    return {
        distinctId: typeof user?.distinct_id === 'string' ? user.distinct_id : null,
        project: { teamId, projectId: project.id as number, name: project.name },
        authorizedUrls: authorized_urls,
        dataAttributes: data_attributes,
        entitlements: (entitlements ?? {}) as Record<string, boolean>,
    }
}
