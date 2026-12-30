import { ActionStepType, ActionType, ElementType } from '~/types'

import { FragileSelectorResult } from './selectorQuality'

export type ElementsEventType = {
    count: number
    elements: ElementType[]
    hash: string | null
    type: '$autocapture' | '$rageclick'
}

export interface CountedHTMLElement {
    count: number // total of types of clicks
    clickCount: number // autocapture clicks
    rageclickCount: number
    deadclickCount: number
    element: HTMLElement
    hash: string | null
    selector: string
    position?: number
    actionStep?: ActionStepType
    type: '$autocapture' | '$rageclick' | '$dead_click'
    // whether the browser reports this element as visible
    visible?: boolean
    rect?: ElementRect
}

export interface ElementRect {
    bottom: number
    height: number
    left: number
    right: number
    top: number
    width: number
    x: number
    y: number
}

export interface ElementWithMetadata {
    element: HTMLElement
    rect?: ElementRect
    index?: number
    count?: number
    clickCount?: number
    rageclickCount?: number
    deadclickCount?: number
    position?: number
    apparentZIndex?: number
    visible?: boolean
    actionStep?: ActionStepType
    selectorQuality?: FragileSelectorResult | null
    actions?: ActionElementWithMetadata[]
}

export interface ActionElementWithMetadata extends ElementWithMetadata {
    action: ActionType
    step?: ActionStepType
}
