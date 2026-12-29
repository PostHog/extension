import { listenForMessages } from './background/messageHandler'
import { unbindTab } from './background/pageApi'
import { lockStorage } from './background/privateStorage'
import { extensionBrowser } from './browser/extensionApi'
import { listenForAppMessages, openPanelFromToolbarButton } from './browser/extensionBrowser'

void lockStorage()
openPanelFromToolbarButton()
listenForAppMessages()
listenForMessages()
extensionBrowser.tabs.onRemoved.addListener((tabId) => void unbindTab(tabId))
