import { useSyncExternalStore } from 'react'

const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)')

function subscribe(onChange: () => void): () => void {
    darkModeQuery.addEventListener('change', onChange)
    return () => darkModeQuery.removeEventListener('change', onChange)
}

export function useDarkMode(): boolean {
    return useSyncExternalStore(subscribe, () => darkModeQuery.matches)
}
