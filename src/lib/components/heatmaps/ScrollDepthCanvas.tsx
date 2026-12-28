import clsx from 'clsx'
import { useValues } from 'kea'

import { heatmapDataLogic } from '~/lib/components/heatmaps/heatmapDataLogic'
import { useScrollSync } from '~/lib/components/heatmaps/useScrollSync'
import { cn } from '~/lib/utils/css-classes'
import { humanFriendlyNumber } from '~/lib/utils/numbers'
import { pluralize } from '~/lib/utils/strings'
import { HeatmapElement } from '~/shared/types'

export const scrollDepthColor = (count: number, maxCount: number, heatmapColorPalette: string | null): string => {
    const value = 1 - count / maxCount

    if (heatmapColorPalette === 'default') {
        const safeValue = Math.max(0, Math.min(1, value))
        const hue = Math.round(260 * safeValue)

        // Return hsl color. You can adjust saturation and lightness to your liking
        return `hsl(${hue}, 100%, 50%)`
    }

    const rgba = [0, 0, 0, count / maxCount]

    switch (heatmapColorPalette) {
        case 'red':
            rgba[0] = 255
            break
        case 'green':
            rgba[1] = 255
            break
        case 'blue':
            rgba[2] = 255
            break
        default:
            break
    }

    return `rgba(${rgba.join(', ')})`
}

export function ScrollDepthMouseCanvas({
    mouseY,
    pageMouseY,
    shiftPressed,
    rawHeatmapLoading,
    heatmapElements,
    noun,
}: {
    mouseY: number
    pageMouseY: number
    shiftPressed: boolean
    rawHeatmapLoading: boolean
    heatmapElements: HeatmapElement[]
    noun: string
}): JSX.Element | null {
    const elementInMouseY = heatmapElements.find((x, i) => {
        const lastY = heatmapElements[i - 1]?.y ?? 0
        return pageMouseY >= lastY && pageMouseY < x.y
    })

    const count = elementInMouseY?.count ?? 0
    const maxCount = heatmapElements[0]?.count ?? 0
    const percentage = (count / maxCount) * 100

    return (
        <div
            className="absolute left-0 right-0 flex items-center z-10 -translate-y-1/2"
            style={{
                top: mouseY,
            }}
        >
            <div className="border-b border-default w-full opacity-75" />
            <div
                className={clsx(
                    'bg-default whitespace-nowrap text-primary-inverse rounded p-2 font-semibold opacity-75 hover:opacity-100 transition-all',
                    !shiftPressed ? 'pointer-events-auto' : 'pointer-events-none'
                )}
            >
                {rawHeatmapLoading ? (
                    <>Loading...</>
                ) : heatmapElements.length ? (
                    <>
                        {percentage.toPrecision(4)}% scrolled this far ({humanFriendlyNumber(count)} of{' '}
                        {pluralize(maxCount, noun)})
                    </>
                ) : (
                    <>No scroll data for the current dimension range</>
                )}
            </div>

            <div className="border-b border-default w-10 opacity-75" />
        </div>
    )
}

export function ScrollDepthCanvas(): JSX.Element | null {
    const { heatmapElements, heatmapColorPalette, isReady } = useValues(heatmapDataLogic({ context: 'toolbar' }))
    const { innerRef } = useScrollSync()
    const maxCount = heatmapElements[0]?.count ?? 0

    if (!heatmapElements.length) {
        return null
    }

    return (
        <div className="absolute inset-0 overflow-hidden w-full h-full" data-attr="scroll-depth-canvas">
            <div
                ref={innerRef}
                className={cn(
                    'absolute top-0 left-0 right-0 transition-opacity duration-150',
                    isReady ? 'heatmaps-ready opacity-100' : 'heatmaps-loading opacity-40 pointer-events-none'
                )}
                style={{
                    willChange: 'transform',
                }}
            >
                {heatmapElements.map(({ y, count }, i) => {
                    const top = Math.round(heatmapElements[i - 1]?.y ?? 0)
                    return (
                        <div
                            key={y}
                            className="absolute left-0 w-full opacity-50"
                            style={{
                                top,
                                height: Math.round(y) - top,
                                backgroundColor: scrollDepthColor(count, maxCount, heatmapColorPalette),
                            }}
                        />
                    )
                })}
            </div>
        </div>
    )
}
