import { listenForMessages } from './background/messageHandler'
import { unbindTab } from './background/pageApi'
import { extensionBrowser } from './browser/extensionApi'
import { listenForAppMessages, openPanelFromToolbarButton } from './browser/extensionBrowser'
import { deleteOldStorageOnUpdate } from './browser/privateStorage'

deleteOldStorageOnUpdate()
openPanelFromToolbarButton()
listenForAppMessages()
listenForMessages()
extensionBrowser.tabs.onRemoved.addListener((tabId) => void unbindTab(tabId))
