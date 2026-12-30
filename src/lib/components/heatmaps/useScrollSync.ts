import { useEffect, useRef } from 'react'

import { toolbarConfigLogic } from '~/shared/toolbarConfigLogic'

export function useScrollSync(): {
    innerRef: React.RefObject<HTMLDivElement>
    scrollYRef: React.MutableRefObject<number>
} {
    const innerRef = useRef<HTMLDivElement>(null)
    const scrollYRef = useRef<number>(0)

    useEffect(() => {
        const posthogInstance = toolbarConfigLogic.findMounted()?.values.posthog ?? null

        let rafId: number | undefined
        let lastScrollY = -1

        const onFrame = (): void => {
            const scrollY = posthogInstance?.scrollManager?.scrollY() ?? window.scrollY
            if (scrollY !== lastScrollY) {
                lastScrollY = scrollY
                scrollYRef.current = scrollY
                const inner = innerRef.current
                if (inner) {
                    inner.style.transform = `translateY(${-scrollY}px)`
                }
            }

            rafId = requestAnimationFrame(onFrame)
        }

        rafId = requestAnimationFrame(onFrame)

        return () => {
            if (rafId !== undefined) {
                cancelAnimationFrame(rafId)
            }
        }
    }, [])

    return { innerRef, scrollYRef }
}
