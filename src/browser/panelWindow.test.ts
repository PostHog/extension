import { fakeEvent, fakeStorageArea } from '~/test/fakeExtension'

import type { SafariExtensionApi } from './extensionApi'
import { openPanelInWindow } from './panelWindow'

const SITE_WINDOW = 1
const PANEL_WINDOW = 2

test('a double click opens one panel window, and brings it to the front', async () => {
    const onClicked = fakeEvent<[{ windowId?: number }]>()
    const create = vi.fn(async () => ({ id: PANEL_WINDOW }))
    const update = vi.fn(async () => undefined)
    openPanelInWindow({
        action: { onClicked },
        runtime: { getURL: (path: string) => path },
        storage: { session: fakeStorageArea() },
        windows: { get: async () => ({}), create, update, onRemoved: fakeEvent<[number]>() },
    } as unknown as SafariExtensionApi)

    onClicked.emit({ windowId: SITE_WINDOW })
    onClicked.emit({ windowId: SITE_WINDOW })

    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(PANEL_WINDOW, { focused: true }))
    expect(create).toHaveBeenCalledTimes(1)
})
