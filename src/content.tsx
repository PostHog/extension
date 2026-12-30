import '~/styles/quill.scss'
import '~/page/styles.scss'
import { resetContext } from 'kea'
import { disposablesPlugin } from 'kea-disposables'
import { formsPlugin } from 'kea-forms'
import { loadersPlugin } from 'kea-loaders'
import { localStoragePlugin } from 'kea-localstorage'
import { subscriptionsPlugin } from 'kea-subscriptions'
import { waitForPlugin } from 'kea-waitfor'
import { windowValuesPlugin } from 'kea-window-values'

import '~/styles/tailwind.css'
import { removeOldPageSettings } from '~/page/oldPageSettings'
import { PageHost } from '~/page/pageHost'
import { OVERLAY_ID, OVERLAY_ROOT_ATTRIBUTE } from '~/tools/elements/elementUtils'

import { claimDocument } from './browser/extensionBrowser'

function resetPageContext(): void {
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
    resetPageContext()
    const host = document.createElement('div')
    host.id = OVERLAY_ID
    host.setAttribute(OVERLAY_ROOT_ATTRIBUTE, '')
    // ph-no-capture keeps the page's own posthog-js from recording the overlay.
    host.className = 'ph-no-capture'
    host.style.cssText =
        'position:absolute;top:0;left:0;width:100%;height:100%;overflow:visible;z-index:2147483647;pointer-events:none'
    const shadowRoot = host.attachShadow({ mode: 'open' })
    document.documentElement.appendChild(host)
    new PageHost(shadowRoot, resetPageContext).listen()
}

if (claimDocument()) {
    install()
}
