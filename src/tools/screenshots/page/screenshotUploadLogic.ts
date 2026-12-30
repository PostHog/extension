import { MakeLogicType, actions, kea, listeners, path, props, reducers } from 'kea'
import { loaders } from 'kea-loaders'

import { toast } from '@posthog/quill'

import { ANALYTICS_EVENTS } from '~/lib/analyticsEvents'
import { api } from '~/lib/api'
import { ApiRequestError } from '~/lib/apiRequestError'
import { internalPosthog } from '~/lib/internalPosthog'
import { EventDefinition } from '~/types'

import { captureElementScreenshot, uploadScreenshot } from './screenshot'

export interface ScreenshotUploadLogicProps {
    onSuccess?: () => void
}

export interface screenshotUploadLogicValues {
    eventDefinitions: EventDefinition[]
    eventDefinitionsLoading: boolean
    eventName: string
    isModalOpen: boolean
    isTakingScreenshot: boolean
    screenshot: Blob | null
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
    openModal: (screenshot: Blob) => {
        screenshot: Blob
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
    props({}),

    actions({
        setEventName: (name: string) => ({ name }),
        selectEvent: (definition: EventDefinition) => ({ definition }),
        takeScreenshot: true,
        takeScreenshotFailure: (error: string) => ({ error }),
        openModal: (screenshot: Blob) => ({ screenshot }),
        closeModal: true,
    }),

    reducers({
        isTakingScreenshot: [
            false,
            { takeScreenshot: () => true, openModal: () => false, takeScreenshotFailure: () => false },
        ],
        isModalOpen: [false, { openModal: () => true, closeModal: () => false }],
        screenshot: [null as Blob | null, { openModal: (_, { screenshot }) => screenshot, closeModal: () => null }],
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
                    const result = await api.eventDefinitions.search(query, {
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
                    const { screenshot, selectedDefinition } = screenshotUploadLogic.values
                    if (!screenshot || !selectedDefinition) {
                        throw new Error('Please select an event')
                    }

                    const { mediaId } = await uploadScreenshot(screenshot)
                    breakpoint()

                    // Tagged throw drives submitUploadFailure (which surfaces the toast)
                    // without reporting the failed request as an exception.
                    const result = await api.objectMediaPreviews.create(
                        {
                            uploaded_media_id: mediaId,
                            event_definition_id: selectedDefinition.id,
                        },
                        { context: 'create_object_media_preview' }
                    )
                    breakpoint()
                    if (!result.ok) {
                        throw new ApiRequestError(result.error.detail, result.status)
                    }

                    return { success: true }
                },
            },
        ],
    }),

    listeners(({ actions, props }) => ({
        takeScreenshot: async () => {
            try {
                actions.openModal(await captureElementScreenshot(document.documentElement))
            } catch (error) {
                actions.takeScreenshotFailure(error instanceof Error ? error.message : String(error))
            }
        },
        takeScreenshotFailure: ({ error }) => {
            toast.error({ title: `Failed to take screenshot: ${error}` })
        },
        setEventName: ({ name }) => {
            actions.searchEvents({ query: name })
        },
        submitUploadSuccess: () => {
            // pinned: analytics property value
            internalPosthog.capture(ANALYTICS_EVENTS.MEDIA_PREVIEW_UPLOADED, { source: 'toolbar' })
            toast.success({ title: 'Screenshot uploaded successfully' })
            actions.closeModal()
            props.onSuccess?.()
        },
        submitUploadFailure: ({ error }) => {
            toast.error({ title: `Failed to upload screenshot: ${error}` })
        },
    })),
])
