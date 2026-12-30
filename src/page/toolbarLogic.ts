import { MakeLogicType, actions, connect, kea, listeners, path, reducers } from 'kea'

import { actionsTabLogic } from '~/tools/actions/page/actionsTabLogic'
import { elementsLogic } from '~/tools/elements/page/elementsLogic'
import { experimentsTabLogic } from '~/tools/experiments/page/experimentsTabLogic'
import { heatmapToolbarMenuLogic } from '~/tools/heatmaps/page/heatmapToolbarMenuLogic'

/** The tools that can open themselves, for example when the person picks an action on the page. */
export type MenuState = 'none' | 'actions' | 'experiments'

export interface toolbarLogicValues {
    visibleMenu: MenuState
}

export interface toolbarLogicActions {
    createAction: (element: HTMLElement) => {
        element: HTMLElement
    } // elementsLogic
    setVisibleMenu: (visibleMenu: MenuState) => {
        visibleMenu: MenuState
    }
}

export type toolbarLogicType = MakeLogicType<toolbarLogicValues, toolbarLogicActions>

/** Keeps one tool open on the page at a time when a tool opens another one. */
export const toolbarLogic = kea<toolbarLogicType>([
    path(['toolbar', 'bar', 'toolbarLogic']),
    connect(() => ({
        actions: [elementsLogic, ['createAction']],
        logic: [actionsTabLogic, experimentsTabLogic, heatmapToolbarMenuLogic],
    })),
    actions({
        setVisibleMenu: (visibleMenu: MenuState) => ({ visibleMenu }),
    }),
    reducers({
        visibleMenu: ['none' as MenuState, { setVisibleMenu: (_, { visibleMenu }) => visibleMenu }],
    }),
    listeners(({ actions }) => ({
        setVisibleMenu: ({ visibleMenu }) => {
            elementsLogic.actions.disableInspect()
            heatmapToolbarMenuLogic.actions.disableHeatmap()
            actionsTabLogic.actions.hideButtonActions()

            if (visibleMenu === 'actions') {
                actionsTabLogic.actions.showButtonActions()
            } else if (visibleMenu === 'experiments') {
                experimentsTabLogic.actions.showButtonExperiments()
            }
        },
        createAction: () => {
            actions.setVisibleMenu('actions')
        },
    })),
])
