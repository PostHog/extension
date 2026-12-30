import { useActions, useValues } from 'kea'
import { useId } from 'react'

import {
    Button,
    Field,
    FieldError,
    FieldLabel,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@posthog/quill'

import { extensionAuthLogic } from '~/logics/panel/extensionAuthLogic'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import type { ConnectedProject } from '~/messaging/backgroundMessages'

import { CONNECT_FAILURE_MESSAGES } from './connectFailureMessages'

const nameOf = ({ teamId, name }: ConnectedProject): string => name ?? `Project ${teamId}`

/** Switches between the connected projects, and connects another one. */
export function ExtensionProjectSetting(): JSX.Element | null {
    const { connectedProjects, currentTeamId, panelState } = useValues(extensionPanelLogic)
    const { authenticating, failure } = useValues(extensionAuthLogic)
    const { disconnectProject, switchProject } = useActions(extensionPanelLogic)
    const { authenticate } = useActions(extensionAuthLogic)
    const projectId = useId()
    const current = connectedProjects.find(({ teamId }) => teamId === currentTeamId)

    // A PostHog that is too old is too old for every project.
    if (connectedProjects.length === 0 || panelState.kind === 'unsupported-posthog') {
        return null
    }

    return (
        <Field>
            <FieldLabel htmlFor={projectId}>Project</FieldLabel>
            <Select<number>
                value={current?.teamId ?? null}
                onValueChange={(teamId) => {
                    if (teamId !== null && teamId !== current?.teamId) {
                        switchProject(teamId)
                    }
                }}
            >
                <SelectTrigger id={projectId} className="w-full" data-attr="toolbar-extension-project">
                    <SelectValue>
                        <span className="truncate">{current ? nameOf(current) : 'Choose a project'}</span>
                    </SelectValue>
                </SelectTrigger>
                <SelectContent>
                    {connectedProjects.map((connected) => (
                        <SelectItem key={connected.teamId} value={connected.teamId}>
                            <span className="whitespace-normal wrap-anywhere pe-5">{nameOf(connected)}</span>
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            {/* A panel without a project has its own button to connect. */}
            {panelState.kind === 'not-connected' ? null : (
                <>
                    <Button
                        variant="outline"
                        onClick={authenticate}
                        disabledReason={authenticating ? 'Finish connecting in the sign-in window' : null}
                        data-attr="toolbar-extension-connect-another"
                    >
                        {authenticating ? 'Connecting…' : 'Connect another project'}
                    </Button>
                    {current ? (
                        <Button
                            variant="outline"
                            onClick={() => disconnectProject(current.teamId)}
                            data-attr="toolbar-extension-disconnect"
                        >
                            Disconnect this project
                        </Button>
                    ) : null}
                    {failure ? <FieldError>{CONNECT_FAILURE_MESSAGES[failure]}</FieldError> : null}
                </>
            )}
        </Field>
    )
}
