import { readPrivate, updatePrivate } from '~/browser/privateStorage'
import { asRecord } from '~/lib/utils/records'
import type { ConnectedProject, SessionKey } from '~/messaging/backgroundMessages'

import { listSessions } from './sessionStore'

// pinned: extension storage key, renaming it makes the panel forget which project it shows
const PROJECTS_STORAGE_KEY = 'posthogConnectedProjects'

/** What the extension knows about the connected projects of one PostHog host, next to their sessions. */
interface HostProjects {
    currentTeamId: number | null
    names: Record<string, string>
}

function hostProjects(stored: unknown, uiHost: string): HostProjects {
    const { currentTeamId, names } = asRecord(asRecord(stored)[uiHost])
    return {
        currentTeamId: typeof currentTeamId === 'number' ? currentTeamId : null,
        names: asRecord(names) as Record<string, string>,
    }
}

async function update(uiHost: string, change: (projects: HostProjects) => HostProjects): Promise<void> {
    await updatePrivate(PROJECTS_STORAGE_KEY, (stored) => ({
        ...asRecord(stored),
        [uiHost]: change(hostProjects(stored, uiHost)),
    }))
}

export async function setCurrentProject({ uiHost, teamId }: SessionKey): Promise<void> {
    await update(uiHost, (projects) => ({ ...projects, currentTeamId: teamId }))
}

/** PostHog sends a name only for the project a token belongs to, so the panel keeps it for its list of projects. */
export async function saveProjectName({ uiHost, teamId }: SessionKey, name: string): Promise<void> {
    // The panel asks for the project often, and its name rarely changes.
    if (hostProjects(await readPrivate(PROJECTS_STORAGE_KEY), uiHost).names[teamId] === name) {
        return
    }

    await update(uiHost, (projects) => ({ ...projects, names: { ...projects.names, [teamId]: name } }))
}

/** The project the panel shows, or null when the person has to connect. */
export async function getCurrentProject(uiHost: string): Promise<SessionKey | null> {
    const sessions = await listSessions(uiHost)
    const { currentTeamId } = hostProjects(await readPrivate(PROJECTS_STORAGE_KEY), uiHost)
    if (currentTeamId !== null) {
        // Another project never takes the place of one whose session ended.
        return sessions.some(({ teamId }) => teamId === currentTeamId) ? { uiHost, teamId: currentTeamId } : null
    }

    // Older versions saved sessions without the current project. The newest token is of the project used last.
    const [latest] = sessions.toSorted((a, b) => (b.expiresAt ?? 0) - (a.expiresAt ?? 0))
    if (!latest) {
        return null
    }

    const key = { uiHost, teamId: latest.teamId }
    await setCurrentProject(key)
    return key
}

export async function listConnectedProjects(uiHost: string): Promise<ConnectedProject[]> {
    const sessions = await listSessions(uiHost)
    const { names } = hostProjects(await readPrivate(PROJECTS_STORAGE_KEY), uiHost)
    return sessions.map(({ teamId }) => ({ teamId, name: names[teamId] ?? null }))
}
