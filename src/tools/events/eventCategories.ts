import { EVENT_NAMES } from '~/taxonomy/taxonomy'
import type { EventType } from '~/types'

export type EventCategory = 'posthog' | 'custom' | 'snapshot'

export function classifyEvent(e: EventType): EventCategory {
    if (e.event === '$snapshot') {
        return 'snapshot'
    }

    if (e.event.startsWith('$') || EVENT_NAMES.has(e.event)) {
        return 'posthog'
    }

    return 'custom'
}
