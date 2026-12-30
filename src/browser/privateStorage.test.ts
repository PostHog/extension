import { installFakeExtension } from '~/test/fakeExtension'

import { deleteOldStorageOnUpdate } from './privateStorage'

test('an update deletes what version 0.6 stored', async () => {
    const { storage, runtime } = installFakeExtension()
    await storage.local.set({ posthogToolbarTokens: { 'https://us.posthog.com|1': {} }, posthogUiHost: 'host' })
    deleteOldStorageOnUpdate()

    const [[onInstalled]] = runtime.onInstalled.addListener.mock.calls
    onInstalled()

    await vi.waitFor(() => expect(storage.local.contents).toEqual({}))
})
