import { IconExternal } from '@posthog/icons'
import { Button, Callout, CalloutContent, CalloutDescription } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'

export function WebExperimentsDisabledNotice(): JSX.Element {
    return (
        <Callout tone="warning">
            <CalloutContent>
                <CalloutDescription>
                    Web experiments are off in this page's PostHog setup. To run experiments, set{' '}
                    <code>disable_web_experiments: false</code> in your configuration.{' '}
                    <Button
                        variant="link"
                        nativeButton={false}
                        size="inline"
                        render={
                            <LinkPrimitive
                                to="https://posthog.com/docs/experiments/no-code-web-experiments"
                                target="_blank"
                            />
                        }
                    >
                        Learn more <IconExternal />
                    </Button>
                </CalloutDescription>
            </CalloutContent>
        </Callout>
    )
}
