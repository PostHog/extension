import { Spinner } from '@posthog/quill'

export function ExtensionToolLoading(): JSX.Element {
    return (
        <div className="flex justify-center p-4">
            <Spinner />
        </div>
    )
}
