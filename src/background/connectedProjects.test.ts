import { installFakeExtension } from '~/test/fakeExtension'

import { getCurrentProject, listConnectedProjects, saveProjectName, setCurrentProject } from './connectedProjects'
import { replaceSession, saveSession } from './sessionStore'
import { testSession } from './testSessions'

const UI_HOST = 'https://us.posthog.com'
const FIRST = { uiHost: UI_HOST, teamId: 1 }
const SECOND = { uiHost: UI_HOST, teamId: 2 }

describe('connectedProjects', () => {
    beforeEach(() => {
        installFakeExtension()
    })

    test('keeps a person connected after an update from a version that saved only sessions', async () => {
        const { storage } = installFakeExtension()
        await storage.local.set({
            posthogToolbarTokens: {
                [`${UI_HOST}|1`]: testSession({ expiresAt: 1000 }),
                [`${UI_HOST}|2`]: testSession({ expiresAt: 2000 }),
                'https://eu.posthog.com|3': testSession({ expiresAt: 3000 }),
            },
        })

        await expect(getCurrentProject(UI_HOST)).resolves.toEqual(SECOND)

        // A refresh of the other project's token must not change the choice.
        await saveSession(FIRST, testSession({ accessToken: 'new', expiresAt: 9000 }))
        await expect(getCurrentProject(UI_HOST)).resolves.toEqual(SECOND)
    })

    test('shows no other project when the session of the current one ends', async () => {
        await saveSession(FIRST, testSession({ accessToken: 'first' }))
        await saveSession(SECOND, testSession({ accessToken: 'second' }))
        await setCurrentProject(SECOND)

        await replaceSession(SECOND, 'second', null)

        await expect(getCurrentProject(UI_HOST)).resolves.toBeNull()
        await expect(listConnectedProjects(UI_HOST)).resolves.toEqual([{ teamId: 1, name: null }])
    })

    test('keeps the name of each project when two are saved at once', async () => {
        await saveSession(FIRST, testSession({ accessToken: 'first' }))
        await saveSession(SECOND, testSession({ accessToken: 'second' }))

        await Promise.all([saveProjectName(FIRST, 'Shop'), saveProjectName(SECOND, 'Docs'), setCurrentProject(FIRST)])

        await expect(listConnectedProjects(UI_HOST)).resolves.toEqual([
            { teamId: 1, name: 'Shop' },
            { teamId: 2, name: 'Docs' },
        ])
        await expect(getCurrentProject(UI_HOST)).resolves.toEqual(FIRST)
    })
})
