import { listenForMessages } from './background/messageHandler'
import { unbindTab } from './background/pageApi'
import { finishConnecting } from './background/panelContext'
import { listenForSignIns } from './background/signInWindow'
import { extensionBrowser, isSafari } from './browser/extensionApi'
import { listenForAppMessages, openPanelFromToolbarButton } from './browser/extensionBrowser'
import { deleteOldStorageOnUpdate } from './browser/privateStorage'

deleteOldStorageOnUpdate()
openPanelFromToolbarButton()
listenForAppMessages()
listenForMessages()
extensionBrowser.tabs.onRemoved.addListener((tabId) => void unbindTab(tabId))

// Safari has no sign-in API.
if (isSafari(extensionBrowser)) {
    listenForSignIns(extensionBrowser, finishConnecting)
}
