import { resetContext } from 'kea'
import { disposablesPlugin } from 'kea-disposables'
import { formsPlugin } from 'kea-forms'
import { loadersPlugin } from 'kea-loaders'
import { localStoragePlugin } from 'kea-localstorage'
import { routerPlugin } from 'kea-router'
import { subscriptionsPlugin } from 'kea-subscriptions'
import { testUtilsPlugin } from 'kea-test-utils'
import { waitForPlugin } from 'kea-waitfor'
import { windowValuesPlugin } from 'kea-window-values'

import { toolbarConfigLogic } from '~/shared/toolbarConfigLogic'
import type { ToolbarConfigProps } from '~/shared/toolbarConfigLogic'

/** Loader failures that a test causes on purpose stay out of the output. */
export function initKeaTests(): void {
    resetContext({
        plugins: [
            testUtilsPlugin(),
            disposablesPlugin,
            localStoragePlugin(),
            windowValuesPlugin({ window }),
            routerPlugin(),
            formsPlugin,
            loadersPlugin({ onFailure: () => undefined }),
            subscriptionsPlugin,
            waitForPlugin,
        ],
    })
}

/** Page tools that are signed in to project 1, which has environment 2. */
export function mountSignedInConfig(props: Partial<ToolbarConfigProps> = {}): void {
    toolbarConfigLogic
        .build({
            uiHost: 'http://localhost',
            project: { teamId: 2, projectId: 1 },
            dataAttributes: [],
            posthog: null,
            ...props,
        })
        .mount()
}
