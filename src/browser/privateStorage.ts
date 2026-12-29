import { extensionBrowser, isChrome } from '~/browser/extensionApi'

const DATABASE_NAME = 'posthog'
const OBJECT_STORE_NAME = 'private'

let locked: Promise<void> | null = null

/**
 * Keeps content scripts out of the extension's storage, which Chrome lets them read unless this is set. Firefox has no
 * such setting.
 */
export function lockStorage(): Promise<void> {
    // Only Chrome can lock it.
    if (!isChrome(extensionBrowser)) {
        return Promise.resolve()
    }

    locked ??= extensionBrowser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    return locked
}

/**
 * Reads what only the extension's own pages may see. Firefox can't lock `storage.local`, so there the value is in
 * IndexedDB, which belongs to the extension's origin and which a content script can't open.
 *
 * Changing the check for Chrome here or in `writePrivate` would move the tokens and sign people out.
 */
export async function readPrivate(key: string): Promise<unknown> {
    if (isChrome(extensionBrowser)) {
        return (await extensionBrowser.storage.local.get(key))[key]
    }

    return await inObjectStore('readonly', (store) => store.get(key))
}

export async function writePrivate(key: string, value: unknown): Promise<void> {
    if (isChrome(extensionBrowser)) {
        await lockStorage()
        await extensionBrowser.storage.local.set({ [key]: value })
        return
    }

    await inObjectStore('readwrite', (store) => store.put(value, key))
}

let lastUpdate: Promise<void> = Promise.resolve()

/** Updates run one after another, because two at once could undo each other. */
export function updatePrivate(key: string, change: (value: unknown) => unknown): Promise<void> {
    const update = lastUpdate.then(async () => await writePrivate(key, change(await readPrivate(key))))
    lastUpdate = update.catch(() => undefined)
    return update
}

async function inObjectStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await openDatabase()

    try {
        return await new Promise<T>((resolve, reject) => {
            const transaction = database.transaction(OBJECT_STORE_NAME, mode)
            const request = run(transaction.objectStore(OBJECT_STORE_NAME))
            transaction.oncomplete = () => resolve(request.result)
            transaction.onabort = () => reject(transaction.error)
        })
    } finally {
        database.close()
    }
}

function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE_NAME, 1)
        request.onupgradeneeded = () => request.result.createObjectStore(OBJECT_STORE_NAME)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
}
