import { MakeLogicType, actions, connect, kea, listeners, path, reducers } from 'kea'

import { actionsTabLogic } from '~/tools/actions/page/actionsTabLogic'
import { elementsLogic } from '~/tools/elements/page/elementsLogic'
import { experimentsTabLogic } from '~/tools/experiments/page/experimentsTabLogic'
import { heatmapLogic } from '~/tools/heatmaps/page/heatmapLogic'

/** The tools that can open themselves, for example when the person picks an action on the page. */
export type MenuState = 'none' | 'actions' | 'experiments'

export interface visibleMenuLogicValues {
    visibleMenu: MenuState
}

export interface visibleMenuLogicActions {
    createAction: (element: HTMLElement) => {
        element: HTMLElement
    } // elementsLogic
    setVisibleMenu: (visibleMenu: MenuState) => {
        visibleMenu: MenuState
    }
}

export type visibleMenuLogicType = MakeLogicType<visibleMenuLogicValues, visibleMenuLogicActions>

/** Keeps one tool open on the page at a time when a tool opens another one. */
export const visibleMenuLogic = kea<visibleMenuLogicType>([
    path(['toolbar', 'bar', 'toolbarLogic']),
    connect(() => ({
        actions: [elementsLogic, ['createAction']],
        logic: [actionsTabLogic, experimentsTabLogic, heatmapLogic],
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
            heatmapLogic.actions.disableHeatmap()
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
