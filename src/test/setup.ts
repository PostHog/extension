import { configure } from '@testing-library/react'

import { installFakeExtension } from './fakeExtension'

configure({ testIdAttribute: 'data-attr' })

// jsdom has no layout, so it leaves these out.
document.elementsFromPoint ??= () => []
Element.prototype.getAnimations ??= () => []
Element.prototype.scrollIntoView ??= () => undefined
Blob.prototype.arrayBuffer ??= function (this: Blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as ArrayBuffer)
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(this)
    })
}
window.scrollTo = () => undefined
window.matchMedia ??= (query) =>
    ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
    }) as unknown as MediaQueryList
globalThis.CSS ??= {} as typeof CSS
CSS.escape ??= (value) => value

class FakeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
globalThis.ResizeObserver ??= FakeObserver as unknown as typeof ResizeObserver
globalThis.IntersectionObserver ??= FakeObserver as unknown as typeof IntersectionObserver

beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    installFakeExtension()
})
