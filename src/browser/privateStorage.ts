import { extensionBrowser } from '~/browser/extensionApi'
import { createQueue } from '~/lib/utils/async'

const DATABASE_NAME = 'posthog'
const OBJECT_STORE_NAME = 'private'

/** Version 0.6 kept its data in `storage.local`. Remove this once nobody updates from it. */
export function deleteOldStorageOnUpdate(): void {
    extensionBrowser.runtime.onInstalled.addListener(
        () => void extensionBrowser.storage.local.remove(['posthogToolbarTokens', 'posthogUiHost'])
    )
}

/**
 * Reads what only the extension's own pages may see. It's in IndexedDB, which belongs to the extension's origin, so a
 * content script can't open it in any browser. Content scripts can read and change `storage.local`.
 */
export async function readPrivate(key: string): Promise<unknown> {
    return await inObjectStore('readonly', (store) => store.get(key))
}

export async function writePrivate(key: string, value: unknown): Promise<void> {
    await inObjectStore('readwrite', (store) => store.put(value, key))
}

const enqueue = createQueue()

/** Updates run one after another, because two at once could undo each other. */
export async function updatePrivate(key: string, change: (value: unknown) => unknown): Promise<void> {
    await enqueue(async () => await writePrivate(key, change(await readPrivate(key))))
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
