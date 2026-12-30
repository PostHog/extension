import type { Mock } from 'vitest'

import {
    API_REQUEST_MESSAGE,
    ApiRequest,
    FormField,
    ApiRequestMessage,
    ApiResponse,
} from '~/messaging/backgroundMessages'

const PUBLISHED_REDIRECT_URI = 'https://khajokjedaapggnioajbdaoaaedaaoeg.chromiumapp.org/'
const TEST_UI_HOST = 'http://localhost'

type StorageArea = ReturnType<typeof fakeStorageArea>

export interface FakeEvent<Args extends unknown[]> {
    addListener: (listener: (...args: Args) => void) => void
    removeListener: (listener: (...args: Args) => void) => void
    emit: (...args: Args) => void
    listeners: Set<(...args: Args) => void>
}

export function fakeEvent<Args extends unknown[]>(): FakeEvent<Args> {
    const listeners = new Set<(...args: Args) => void>()
    return {
        addListener: (listener) => void listeners.add(listener),
        removeListener: (listener) => void listeners.delete(listener),
        emit: (...args) => listeners.forEach((listener) => listener(...args)),
        listeners,
    }
}

export function fakeStorageArea(): {
    contents: Record<string, unknown>
    get: (key: string) => Promise<Record<string, unknown>>
    set: (items: Record<string, unknown>) => Promise<void>
    remove: (keys: string | string[]) => Promise<void>
} {
    const contents: Record<string, unknown> = {}
    return {
        contents,
        get: async (key) => (key in contents ? { [key]: structuredClone(contents[key]) } : {}),
        set: async (items) => {
            Object.assign(contents, structuredClone(items))
        },
        remove: async (keys) => {
            for (const key of [keys].flat()) {
                delete contents[key]
            }
        },
    }
}

function toFormData(fields: FormField[]): FormData {
    const form = new FormData()
    for (const field of fields) {
        if ('value' in field) {
            form.append(field.name, field.value)
        } else {
            form.append(field.name, new File([atob(field.base64)], field.fileName, { type: field.contentType }))
        }
    }

    return form
}

/** Sends the page tools' API requests to `global.fetch`, so a test can set what PostHog answers. */
async function sendToFetch(request: ApiRequest): Promise<ApiResponse> {
    const body = request.body?.kind === 'form' ? toFormData(request.body.fields) : request.body?.json
    try {
        const response = await fetch(TEST_UI_HOST + request.path, { method: request.method, body })
        if (response.status === 401) {
            return { kind: 'signed-out' }
        }

        return { kind: 'response', status: response.status ?? 200, body: JSON.stringify(await response.json()) }
    } catch {
        return { kind: 'network-error' }
    }
}

export interface FakeExtension {
    storage: { local: StorageArea; session: StorageArea }
    runtime: { onInstalled: { addListener: Mock<(listener: () => void) => void> } }
    identity: {
        getRedirectURL: Mock<() => string>
        launchWebAuthFlow: Mock<(details: { url: string; interactive: boolean }) => Promise<string>>
    }
}

// Modules keep a reference to `chrome`, so every test fills the same object again.
const fakeChrome = {}
;(globalThis as unknown as { chrome: unknown }).chrome = fakeChrome

/** Installs a `chrome` with working storage and with a background worker that is always signed in. */
export function installFakeExtension(): FakeExtension {
    const storage = { local: fakeStorageArea(), session: fakeStorageArea() }
    const identity = {
        getRedirectURL: vi.fn(() => PUBLISHED_REDIRECT_URI),
        launchWebAuthFlow: vi.fn(async () => await Promise.reject(new Error('The user did not approve access.'))),
    }
    const onInstalled = { addListener: vi.fn<(listener: () => void) => void>() }
    Object.assign(fakeChrome, {
        // Only Chrome has it, so the extension knows that it runs in Chrome.
        sidePanel: {},
        storage,
        identity,
        permissions: { contains: async () => true },
        runtime: {
            id: 'extension-id',
            onInstalled,
            getURL: (path: string) => `chrome-extension://extension-id/${path}`,
            sendMessage: async (message: ApiRequestMessage) =>
                message.type === API_REQUEST_MESSAGE ? await sendToFetch(message.request) : true,
        },
    })
    return { storage, identity, runtime: { onInstalled } }
}
