import { pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { roundHogBoldUrl, roundHogMediumUrl } from '@posthog/brand/fonts'
import cursorHogUrl from '@posthog/brand/hoggies/png/cursor'
import { Logo } from '@posthog/brand/logo'

import { PANEL_SIZE, SITE_SIZE } from './captureSite.mjs'

const BAR_HEIGHT = 44
const WINDOW_WIDTH = SITE_SIZE.width + PANEL_SIZE.width

const logo = (props) =>
    renderToStaticMarkup(createElement(Logo, { ...props, style: { display: 'block', width: '100%' } }))

const baseCss = `
@font-face { font-family: RoundHog; font-weight: 500; src: url(${roundHogMediumUrl}) format('woff2'); }
@font-face { font-family: RoundHog; font-weight: 800; src: url(${roundHogBoldUrl}) format('woff2'); }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: RoundHog, sans-serif; -webkit-font-smoothing: antialiased; position: relative; overflow: hidden; }
.window { position: absolute; width: ${WINDOW_WIDTH}px; transform-origin: 0 0; border-radius: 14px; overflow: hidden; background: #fff; box-shadow: 0 0 0 1px rgba(17, 17, 17, 0.14), 0 25px 50px -12px rgba(0, 0, 0, 0.25); }
.bar { height: ${BAR_HEIGHT}px; background: #e4e5de; display: flex; align-items: center; gap: 8px; padding: 0 16px; border-bottom: 1px solid #d0d1c9; }
.dot { width: 12px; height: 12px; border-radius: 50%; }
.url { margin-left: 16px; height: 28px; width: 480px; border-radius: 14px; background: #fff; font: 400 14px -apple-system, 'Helvetica Neue', sans-serif; color: #4d4f46; display: flex; align-items: center; padding: 0 14px; }
.extension { margin-left: auto; width: 40px; }
.content { display: flex; }
.site { display: block; width: ${SITE_SIZE.width}px; }
.panel { display: block; width: ${PANEL_SIZE.width}px; border-left: 1px solid #d0d1c9; }
`

const browserWindow = ({ shot, scale, left, top }) => `
<div class="window" style="left: ${left}px; top: ${top}px; transform: scale(${scale})">
  <div class="bar">
    <span class="dot" style="background: #ff5f57"></span><span class="dot" style="background: #febc2e"></span><span class="dot" style="background: #28c840"></span>
    <span class="url">twig.com</span>
    <span class="extension">${logo({ layout: 'logomark' })}</span>
  </div>
  <div class="content"><img class="site" src="${pathToFileURL(shot.site).href}"><img class="panel" src="${pathToFileURL(shot.panel).href}"></div>
</div>`

/** One tool on the example site, under a headline. `[words]` in the title get the highlight. */
export function screenshotHtml({ title, subtitle, shot, width, height }) {
    const margin = 48
    const highlighted = title.replace(/\[(.+)\]/, '<em>$1</em>')
    return `<!doctype html><html><head><style>${baseCss}
body { width: ${width}px; height: ${height}px; background: #eeefe9; color: #111; }
header { position: absolute; left: ${margin}px; right: ${margin}px; top: 34px; display: flex; align-items: center; justify-content: space-between; }
h1 { font-size: 44px; font-weight: 800; line-height: 1.15; letter-spacing: -0.5px; }
em { font-style: normal; color: #0457ff; background: linear-gradient(rgba(4, 87, 255, 0.14), rgba(4, 87, 255, 0.14)) 0 58% / 100% 78% no-repeat; border-radius: 6px; padding: 0 8px; margin: 0 -2px; }
p { margin-top: 6px; font-size: 22px; font-weight: 500; color: #4d4f46; }
.logo { width: 190px; flex: none; }
</style></head><body>
<header><div><h1>${highlighted}</h1><p>${subtitle}</p></div><div class="logo">${logo({})}</div></header>
${browserWindow({ shot, scale: (width - 2 * margin) / WINDOW_WIDTH, left: margin, top: 148 })}
</body></html>`
}

/** A promo tile: the name, what it is, and the real window running off the edge. */
export function tileHtml({
    width,
    height,
    padding,
    logoWidth,
    taglineSize,
    windowLeft,
    windowTop,
    windowScale,
    hog,
    shot,
}) {
    return `<!doctype html><html><head><style>${baseCss}
body { width: ${width}px; height: ${height}px; background: #ff5c1c; }
.copy { position: absolute; left: ${padding}px; top: 0; bottom: 0; display: flex; flex-direction: column; justify-content: center; gap: ${Math.round(taglineSize * 0.6)}px; }
.logo { width: ${logoWidth}px; }
.tagline { font-size: ${taglineSize}px; font-weight: 800; color: #fff; line-height: 1.1; letter-spacing: -0.5px; }
.hog { position: absolute; left: ${hog.left}px; bottom: ${hog.bottom}px; width: ${hog.size}px; height: ${hog.size}px; }
</style></head><body>
${shot ? browserWindow({ shot, scale: windowScale, left: windowLeft, top: windowTop }) : ''}
<div class="copy"><div class="logo">${logo({ variant: 'mono', color: '#fff' })}</div><div class="tagline">Right next to<br>your website</div></div>
<img class="hog" src="${cursorHogUrl}">
</body></html>`
}
