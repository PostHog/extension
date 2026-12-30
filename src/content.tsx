import '~/styles/quill.scss'
import '~/shared/styles.scss'
import { resetContext } from 'kea'
import { disposablesPlugin } from 'kea-disposables'
import { formsPlugin } from 'kea-forms'
import { loadersPlugin } from 'kea-loaders'
import { localStoragePlugin } from 'kea-localstorage'
import { subscriptionsPlugin } from 'kea-subscriptions'
import { waitForPlugin } from 'kea-waitfor'
import { windowValuesPlugin } from 'kea-window-values'

import '~/styles/tailwind.css'
import { removeOldPageSettings } from '~/shared/oldPageSettings'
import { TOOLBAR_EXTENSION_ID, TOOLBAR_ROOT_ATTRIBUTE } from '~/shared/utils'

import { answerContentScriptPing } from './browser/extensionBrowser'
import { PageToolbarHost } from './components/page/pageToolbarHost'

const INSTALLED_FLAG = '__posthogToolbarExtensionContent'

function resetPageToolbarContext(): void {
    // The logics persist settings in the page's own localStorage, so the prefix keeps them apart from the page's keys.
    resetContext({
        plugins: [
            disposablesPlugin,
            localStoragePlugin({ prefix: 'posthogExtension' }),
            windowValuesPlugin({ window }),
            formsPlugin,
            loadersPlugin,
            subscriptionsPlugin,
            waitForPlugin,
        ],
    })
}

function install(): void {
    removeOldPageSettings(localStorage)
    resetPageToolbarContext()
    const host = document.createElement('div')
    host.id = TOOLBAR_EXTENSION_ID
    host.setAttribute(TOOLBAR_ROOT_ATTRIBUTE, '')
    // ph-no-capture keeps the page's own posthog-js from recording the overlay.
    host.className = 'ph-no-capture'
    host.style.cssText =
        'position:absolute;top:0;left:0;width:100%;height:100%;overflow:visible;z-index:2147483647;pointer-events:none'
    const shadowRoot = host.attachShadow({ mode: 'open' })
    document.documentElement.appendChild(host)
    new PageToolbarHost(shadowRoot, resetPageToolbarContext).listen()
    answerContentScriptPing()
}

const contentGlobal = globalThis as unknown as Record<string, boolean | undefined>
if (!contentGlobal[INSTALLED_FLAG]) {
    contentGlobal[INSTALLED_FLAG] = true
    install()
}
