import { removeOldPageSettings } from './oldPageSettings'

test("deletes the settings of version 0.6, and keeps the website's own", () => {
    localStorage.setItem('posthogToolbarExtension.toolbar.more.piiMaskingEnabled', 'true')
    localStorage.setItem('posthogToolbarExtension.toolbar.more.piiMaskingColor', '"red"')
    localStorage.setItem('cart', '3 items')

    removeOldPageSettings(localStorage)

    expect(Object.keys(localStorage)).toEqual(['cart'])
})
