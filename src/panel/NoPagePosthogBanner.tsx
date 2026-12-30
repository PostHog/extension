import { Callout, CalloutContent, CalloutDescription } from '@posthog/quill'

/** `consequence` finishes the sentence, for example "the debugger can't see its events." */
export function NoPagePosthogBanner({ consequence }: { consequence: string }): JSX.Element {
    return (
        <Callout tone="info">
            <CalloutContent>
                <CalloutDescription>
                    This page doesn't load posthog-js as <code>window.posthog</code>, so {consequence}
                </CalloutDescription>
            </CalloutContent>
        </Callout>
    )
}
