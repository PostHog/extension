import { MakeLogicType, actions, kea, listeners, path, props, reducers } from 'kea'
import { loaders } from 'kea-loaders'

import { toast } from '@posthog/quill'

import { toolbarApi } from '~/shared/toolbarApi'
import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'
import { ToolbarRequestError } from '~/shared/toolbarRequestError'
import { captureElementScreenshot, uploadScreenshot } from '~/shared/utils/screenshot'
import { EventDefinition } from '~/types'

export interface ScreenshotUploadLogicProps {
    onSuccess?: () => void
}

export interface screenshotUploadLogicValues {
    eventDefinitions: EventDefinition[]
    eventDefinitionsLoading: boolean
    eventName: string
    isModalOpen: boolean
    isTakingScreenshot: boolean
    previewUrl: string | null
    selectedDefinition: EventDefinition | null
    uploadResult: {
        success: boolean
    } | null
    uploadResultLoading: boolean
}

export interface screenshotUploadLogicActions {
    closeModal: () => {
        value: true
    }
    openModal: (previewUrl: string) => {
        previewUrl: string
    }
    searchEvents: ({ query }: { query: string }) => {
        query: string
    }
    searchEventsFailure: (
        error: string,
        errorObject?: any
    ) => {
        error: string
        errorObject?: any
    }
    searchEventsSuccess: (
        eventDefinitions: EventDefinition[],
        payload?: {
            query: string
        }
    ) => {
        eventDefinitions: EventDefinition[]
        payload?: {
            query: string
        }
    }
    selectEvent: (definition: EventDefinition) => {
        definition: EventDefinition
    }
    setEventName: (name: string) => {
        name: string
    }
    submitUpload: (_: any) => any
    submitUploadFailure: (
        error: string,
        errorObject?: any
    ) => {
        error: string
        errorObject?: any
    }
    submitUploadSuccess: (
        uploadResult: {
            success: true
        },
        payload?: any
    ) => {
        uploadResult: {
            success: true
        }
        payload?: any
    }
    takeScreenshot: () => {
        value: true
    }
    takeScreenshotFailure: (error: string) => {
        error: string
    }
}

export type screenshotUploadLogicType = MakeLogicType<
    screenshotUploadLogicValues,
    screenshotUploadLogicActions,
    ScreenshotUploadLogicProps
>

export const screenshotUploadLogic = kea<screenshotUploadLogicType>([
    path(['toolbar', 'screenshot-upload', 'screenshotUploadLogic']),
    props({} as ScreenshotUploadLogicProps),

    actions({
        setEventName: (name: string) => ({ name }),
        selectEvent: (definition: EventDefinition) => ({ definition }),
        takeScreenshot: true,
        takeScreenshotFailure: (error: string) => ({ error }),
        openModal: (previewUrl: string) => ({ previewUrl }),
        closeModal: true,
    }),

    reducers({
        isTakingScreenshot: [
            false,
            { takeScreenshot: () => true, openModal: () => false, takeScreenshotFailure: () => false },
        ],
        isModalOpen: [false, { openModal: () => true, closeModal: () => false }],
        previewUrl: [null as string | null, { openModal: (_, { previewUrl }) => previewUrl, closeModal: () => null }],
        eventName: [
            '',
            {
                setEventName: (_, { name }) => name,
                selectEvent: (_, { definition }) => definition.name,
                closeModal: () => '',
            },
        ],
        selectedDefinition: [
            null as EventDefinition | null,
            {
                selectEvent: (_, { definition }) => definition,
                setEventName: () => null,
                closeModal: () => null,
            },
        ],
    }),

    loaders({
        eventDefinitions: [
            [] as EventDefinition[],
            {
                searchEvents: async ({ query }: { query: string }, breakpoint) => {
                    if (!query.trim()) {
                        return []
                    }
                    await breakpoint(300)
                    const result = await toolbarApi.eventDefinitions.search(query, {
                        context: 'search_event_definitions',
                    })

                    breakpoint()
                    if (!result.ok) {
                        return []
                    }
                    return result.data.results ?? []
                },
            },
        ],
        uploadResult: [
            null as null | { success: boolean },
            {
                submitUpload: async (_, breakpoint) => {
                    const { previewUrl, selectedDefinition } = screenshotUploadLogic.values
                    if (!previewUrl || !selectedDefinition) {
                        throw new Error('Please select an event')
                    }

                    const previewResponse = await fetch(previewUrl)
                    if (!previewResponse.ok) {
                        throw new ToolbarRequestError('Failed to read screenshot preview', previewResponse.status)
                    }
                    const blob = await previewResponse.blob()
                    const { mediaId } = await uploadScreenshot(blob)
                    breakpoint()

                    // Tagged throw drives submitUploadFailure (which surfaces the toast)
                    // without reporting the failed request as an exception.
                    const result = await toolbarApi.objectMediaPreviews.create(
                        {
                            uploaded_media_id: mediaId,
                            event_definition_id: selectedDefinition.id,
                        },
                        { context: 'create_object_media_preview' }
                    )
                    breakpoint()
                    if (!result.ok) {
                        throw new ToolbarRequestError(result.error.detail, result.status)
                    }

                    return { success: true }
                },
            },
        ],
    }),

    listeners(({ actions, props, values }) => ({
        takeScreenshot: async () => {
            try {
                const blob = await captureElementScreenshot(document.documentElement)
                actions.openModal(URL.createObjectURL(blob))
            } catch (error) {
                actions.takeScreenshotFailure(error instanceof Error ? error.message : String(error))
            }
        },
        takeScreenshotFailure: ({ error }) => {
            toast.error({ title: `Failed to take screenshot: ${error}` })
        },
        closeModal: () => {
            if (values.previewUrl) {
                URL.revokeObjectURL(values.previewUrl)
            }
        },
        setEventName: ({ name }) => {
            actions.searchEvents({ query: name })
        },
        submitUploadSuccess: () => {
            toolbarPosthogJS.capture('media preview uploaded', { source: 'toolbar' })
            toast.success({ title: 'Screenshot uploaded successfully' })
            actions.closeModal()
            props.onSuccess?.()
        },
        submitUploadFailure: ({ error }) => {
            toast.error({ title: `Failed to upload screenshot: ${error}` })
        },
    })),
])
