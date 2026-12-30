import { getContext } from 'kea'
import { Root, createRoot } from 'react-dom/client'

import { PortalContainerContext, ToastProvider, TooltipProvider } from '@posthog/quill'

import type { ExtensionPort } from '~/browser/extensionApi'
import { extensionFileUrl, onPageConnect } from '~/browser/extensionBrowser'
import { sessionLogic } from '~/lib/sessionLogic'
import { PagePosthogBridge, onPagePosthogAppeared, requestPageAnalytics } from '~/messaging/pagePosthogBridge'
import { PageMessage, PageMode, PageSession, PageState, isPageRequest } from '~/messaging/pageProtocol'
import { ElementOverlays } from '~/tools/elements/page/ElementOverlays'
import { pageExperimentsLogic } from '~/tools/experiments/page/pageExperimentsLogic'
import type { FlagComparison } from '~/tools/flags/page/flagComparisonLogic'
import { pageFlagsLogic } from '~/tools/flags/page/pageFlagsLogic'
import { pageMoreLogic } from '~/tools/more/page/pageMoreLogic'

import { pageLogic, readPageState } from './pageLogic'

const STATE_POST_INTERVAL_MS = 100

// A reload or a quick reopen of the panel keeps the page tools, and their loaded data, for this long.
const IDLE_STOP_MS = 30 * 1000

function PageOverlays({ container }: { container: HTMLElement }): JSX.Element {
    return (
        // The stylesheet scopes its colors to a theme attribute.
        // eslint-disable-next-line react/no-unknown-property
        <div data-quill {...{ theme: 'light' }}>
            <PortalContainerContext.Provider value={container}>
                <ToastProvider placement="top-center">
                    <TooltipProvider>
                        <ElementOverlays />
                    </TooltipProvider>
                </ToastProvider>
            </PortalContainerContext.Provider>
        </div>
    )
}

export class PageHost {
    private session: { session: PageSession; href: string } | null = null
    private posthogBridge: PagePosthogBridge | null = null
    private unmountLogics: (() => void) | null = null
    private overlayRoot: Root | null = null
    private ports = new Set<ExtensionPort>()
    private lastState: PageState | null = null
    private lastScreenshotPreview: string | null = null
    private lastFlagComparison: FlagComparison | null = null
    private postTimeout: ReturnType<typeof setTimeout> | null = null
    private idleTimeout: ReturnType<typeof setTimeout> | null = null
    private starting: Promise<void> | null = null

    constructor(
        private readonly shadowRoot: ShadowRoot,
        private readonly resetLogics: () => void
    ) {}

    listen(): void {
        onPageConnect((port) => this.addPort(port))
        // A page that loads posthog-js after the page tools started gets them again with the page's posthog-js.
        onPagePosthogAppeared(() => {
            const current = this.session
            if (this.unmountLogics && !this.posthogBridge && current) {
                const { mode } = pageLogic.values
                this.stop()
                this.queueStart(current.session, current.href, [...this.ports], mode)
            }
        })
    }

    private addPort(port: ExtensionPort): void {
        this.ports.add(port)
        this.clearIdleTimeout()
        port.onMessage.addListener((message) => {
            if (!isPageRequest(message)) {
                return
            }

            if ('tool' in message) {
                void this.starting?.then(() => {
                    if (this.unmountLogics) {
                        pageLogic.actions.handleCommand(message)
                    }
                })
                return
            }

            this.queueStart(message.session, message.href, [port])
        })
        port.onDisconnect.addListener(() => {
            this.ports.delete(port)
            if (this.ports.size === 0 && this.unmountLogics) {
                // Without a panel nobody can turn the page tools off, so they stop with the last panel.
                pageLogic.actions.setMode('none')
                this.idleTimeout = setTimeout(() => this.stop(), IDLE_STOP_MS)
            }
        })
    }

    /** Starts run one after another, so two panels connecting at once can't mount the page tools twice. */
    private queueStart(session: PageSession, href: string, ports: ExtensionPort[], mode?: PageMode): void {
        this.starting = (this.starting ?? Promise.resolve())
            // A start that failed must not stop the ones after it.
            .catch(() => undefined)
            .then(() => this.start(session, href))
            .then(() => {
                if (mode && mode !== 'none') {
                    pageLogic.actions.setMode(mode)
                }

                ports.forEach((port) => this.postFullState(port))
            })
    }

    private async start(session: PageSession, href: string): Promise<void> {
        const previous = this.session?.session
        this.session = { session, href }
        // The tools of another project still have its data, so they start again.
        const isSameProject = previous?.uiHost === session.uiHost && previous.project.teamId === session.project.teamId
        if (this.unmountLogics && isSameProject) {
            sessionLogic.actions.setProject(session.project)
            pageLogic.actions.handleCommand({ tool: 'session', command: { type: 'set-href', href } })
            return
        }

        this.stop()
        const pageAnalytics = await requestPageAnalytics()
        this.posthogBridge = pageAnalytics
            ? new PagePosthogBridge(pageAnalytics, (status) =>
                  pageFlagsLogic.findMounted()?.actions.setFlagMutationStatus(status)
              )
            : null
        const unsubscribe = getContext().store.subscribe(() => this.scheduleStatePost())
        const unmountConfig = sessionLogic({
            ...session,
            posthog: this.posthogBridge?.posthog ?? null,
        }).mount()
        const unmountPage = pageLogic({ posthogBridge: this.posthogBridge }).mount()
        const unmountMore = pageMoreLogic({ posthogBridge: this.posthogBridge }).mount()
        this.unmountLogics = () => {
            unsubscribe()
            unmountMore()
            unmountPage()
            unmountConfig()
            // The tools mount some logics for good, and they keep sessionLogic with the last session's props
            // mounted. A fresh context makes the next start use the new session.
            this.resetLogics()
        }

        pageLogic.actions.handleCommand({ tool: 'session', command: { type: 'set-href', href } })
        this.renderOverlays()
    }

    private stop(): void {
        // A restart and another project both stop the tools, and the page must not keep a variant preview.
        pageExperimentsLogic.findMounted()?.actions.closeExperiments()
        this.clearIdleTimeout()
        if (this.postTimeout !== null) {
            clearTimeout(this.postTimeout)
            this.postTimeout = null
        }

        this.shadowRoot
            .querySelectorAll(`link[href="${extensionFileUrl('content.css')}"]`)
            .forEach((link) => link.remove())
        this.overlayRoot?.unmount()
        this.overlayRoot = null
        this.unmountLogics?.()
        this.unmountLogics = null
        this.posthogBridge?.dispose()
        this.posthogBridge = null
        this.lastState = null
        this.lastScreenshotPreview = null
        this.lastFlagComparison = null
    }

    private clearIdleTimeout(): void {
        if (this.idleTimeout !== null) {
            clearTimeout(this.idleTimeout)
            this.idleTimeout = null
        }
    }

    private renderOverlays(): void {
        const stylesheet = document.createElement('link')
        stylesheet.rel = 'stylesheet'
        stylesheet.href = extensionFileUrl('content.css')
        const container = document.createElement('div')
        container.setAttribute('theme', 'light')
        container.className = '[&>[data-base-ui-portal]]:pointer-events-auto'
        const overlayRoot = createRoot(container)
        this.overlayRoot = overlayRoot
        // heatmap.js sizes its canvas once, when it mounts, so the overlays wait for the stylesheet that sizes them.
        const render = (): void => {
            if (this.overlayRoot === overlayRoot) {
                overlayRoot.render(<PageOverlays container={container} />)
            }
        }

        stylesheet.addEventListener('load', render, { once: true })
        stylesheet.addEventListener('error', render, { once: true })
        this.shadowRoot.append(stylesheet, container)
    }

    private scheduleStatePost(): void {
        if (this.postTimeout === null && this.unmountLogics && this.ports.size > 0) {
            this.postTimeout = setTimeout(() => {
                this.postTimeout = null
                this.postChanges()
            }, STATE_POST_INTERVAL_MS)
        }
    }

    /** A new panel gets every slice, the other panels keep getting patches. */
    private postFullState(port: ExtensionPort): void {
        if (!this.unmountLogics) {
            return
        }

        const state = readPageState()
        this.lastState = state
        this.post(port, { type: 'state', state })
        const preview = this.screenshotPreview()
        if (preview) {
            this.post(port, { type: 'screenshot-preview', dataUrl: preview })
        }

        const comparison = this.flagComparison()
        if (comparison) {
            this.post(port, { type: 'flag-comparison', comparison })
        }
    }

    private postChanges(): void {
        if (!this.unmountLogics) {
            return
        }

        const state = readPageState()
        const previous = this.lastState
        this.lastState = state
        const patch = Object.fromEntries(
            (Object.keys(state) as (keyof PageState)[])
                .filter((slice) => !previous || state[slice] !== previous[slice])
                .map((slice) => [slice, state[slice]])
        ) as Partial<PageState>
        if (Object.keys(patch).length > 0) {
            this.broadcast({ type: 'patch', patch })
        }

        const preview = this.screenshotPreview()
        if (preview && preview !== this.lastScreenshotPreview) {
            this.broadcast({ type: 'screenshot-preview', dataUrl: preview })
        }

        this.lastScreenshotPreview = preview
        const comparison = this.flagComparison()
        // Unlike the preview, a closed comparison goes out too, so every panel on the tab closes it.
        if (comparison !== this.lastFlagComparison) {
            // Set first, so a send that throws isn't retried with the same images on every store change.
            this.lastFlagComparison = comparison
            this.broadcast({ type: 'flag-comparison', comparison })
        }
    }

    private screenshotPreview(): string | null {
        return pageMoreLogic.findMounted()?.values.screenshotPreview ?? null
    }

    private flagComparison(): FlagComparison | null {
        return pageFlagsLogic.findMounted()?.values.comparison ?? null
    }

    private broadcast(message: PageMessage): void {
        for (const port of this.ports) {
            this.post(port, message)
        }
    }

    private post(port: ExtensionPort, message: PageMessage): void {
        try {
            port.postMessage(message)
        } catch {
            // It closed while the browser kept this page to go back to, and a page doesn't hear about that.
            this.ports.delete(port)
        }
    }
}
