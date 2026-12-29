import { installFakeExtension } from '~/test/fakeExtension'

import { getCurrentProject, listConnectedProjects, saveProjectName, setCurrentProject } from './connectedProjects'
import { CLIENT_ID } from './oauth'
import { replaceSession, saveSession } from './sessionStore'

const UI_HOST = 'https://us.posthog.com'
const FIRST = { uiHost: UI_HOST, teamId: 1 }
const SECOND = { uiHost: UI_HOST, teamId: 2 }

const session = (expiresAt: number | null = null): object => ({
    clientId: CLIENT_ID,
    accessToken: 'access',
    refreshToken: 'refresh',
    expiresAt,
})

describe('connectedProjects', () => {
    beforeEach(() => {
        installFakeExtension()
    })

    test('keeps a person connected after an update from a version that saved only sessions', async () => {
        const { storage } = installFakeExtension()
        await storage.local.set({
            posthogToolbarTokens: {
                [`${UI_HOST}|1`]: session(1000),
                [`${UI_HOST}|2`]: session(2000),
                'https://eu.posthog.com|3': session(3000),
            },
        })

        await expect(getCurrentProject(UI_HOST)).resolves.toEqual(SECOND)

        // A refresh of the other project's token must not change the choice.
        await saveSession(FIRST, { clientId: CLIENT_ID, accessToken: 'new', refreshToken: null, expiresAt: 9000 })
        await expect(getCurrentProject(UI_HOST)).resolves.toEqual(SECOND)
    })

    test('shows no other project when the session of the current one ends', async () => {
        await saveSession(FIRST, { clientId: CLIENT_ID, accessToken: 'first', refreshToken: null, expiresAt: null })
        await saveSession(SECOND, { clientId: CLIENT_ID, accessToken: 'second', refreshToken: null, expiresAt: null })
        await setCurrentProject(SECOND)

        await replaceSession(SECOND, 'second', null)

        await expect(getCurrentProject(UI_HOST)).resolves.toBeNull()
        await expect(listConnectedProjects(UI_HOST)).resolves.toEqual([{ teamId: 1, name: null }])
    })

    test('keeps the name of each project when two are saved at once', async () => {
        await saveSession(FIRST, { clientId: CLIENT_ID, accessToken: 'first', refreshToken: null, expiresAt: null })
        await saveSession(SECOND, { clientId: CLIENT_ID, accessToken: 'second', refreshToken: null, expiresAt: null })

        await Promise.all([saveProjectName(FIRST, 'Shop'), saveProjectName(SECOND, 'Docs'), setCurrentProject(FIRST)])

        await expect(listConnectedProjects(UI_HOST)).resolves.toEqual([
            { teamId: 1, name: 'Shop' },
            { teamId: 2, name: 'Docs' },
        ])
        await expect(getCurrentProject(UI_HOST)).resolves.toEqual(FIRST)
    })
})
