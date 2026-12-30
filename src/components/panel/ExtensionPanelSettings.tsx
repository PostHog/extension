import { useActions, useValues } from 'kea'
import { useId, useState } from 'react'

import { IconChevronRight, IconGear } from '@posthog/icons'
import {
    Button,
    Field,
    FieldLabel,
    Input,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    cn,
} from '@posthog/quill'

import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import { canonicalizeUiHost } from '~/shared/uiHost'

import { ExtensionProjectSetting } from './ExtensionProjectSetting'
import { UsageDataSetting } from './UsageDataSetting'

const CLOUD_HOSTS = [
    { value: 'https://us.posthog.com', label: 'PostHog Cloud US' },
    { value: 'https://eu.posthog.com', label: 'PostHog Cloud EU' },
]
const CUSTOM_HOST = 'custom'

export function ExtensionPanelSettings(): JSX.Element {
    const { uiHost, context, settingsExpanded } = useValues(extensionPanelLogic)
    const { setUiHost, setSettingsExpanded } = useActions(extensionPanelLogic)
    const settingsId = useId()
    const hostId = useId()
    const isCloudHost = CLOUD_HOSTS.some(({ value }) => value === uiHost)
    const [editingCustomHost, setEditingCustomHost] = useState(false)
    const [customHost, setCustomHost] = useState(isCloudHost ? '' : uiHost)
    const canonicalCustomHost = canonicalizeUiHost(customHost)
    const host = new URL(uiHost).host

    const hosts = [...CLOUD_HOSTS, { value: CUSTOM_HOST, label: isCloudHost ? 'Self-hosted' : host }]
    const selectHost = (value: string | null): void => {
        if (value === null) {
            return
        }

        setEditingCustomHost(value === CUSTOM_HOST)
        if (value !== CUSTOM_HOST && value !== uiHost) {
            setUiHost(value)
        }
    }

    return (
        <div data-quill className="mt-auto flex flex-col gap-2 border-t border-border pt-2">
            <Button
                left
                onClick={() => setSettingsExpanded(!settingsExpanded)}
                aria-expanded={settingsExpanded}
                aria-controls={settingsExpanded ? settingsId : undefined}
                data-attr="toolbar-extension-settings-toggle"
            >
                <IconGear />
                <span className="flex-1 truncate text-left text-xs text-muted-foreground">
                    {context ? `${context.project.name} · ${host}` : host}
                </span>
                <IconChevronRight
                    className={cn(
                        'transition-transform motion-reduce:transition-none',
                        settingsExpanded && 'rotate-90'
                    )}
                />
            </Button>
            {settingsExpanded ? (
                <div id={settingsId} className="flex flex-col gap-2">
                    <ExtensionProjectSetting />
                    <Field>
                        <FieldLabel htmlFor={hostId}>PostHog host</FieldLabel>
                        <Select<string>
                            items={hosts}
                            value={editingCustomHost || !isCloudHost ? CUSTOM_HOST : uiHost}
                            onValueChange={selectHost}
                        >
                            <SelectTrigger id={hostId} className="w-full" data-attr="toolbar-extension-host">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {hosts.map(({ value, label }) => (
                                    <SelectItem key={value} value={value}>
                                        <span className="whitespace-normal wrap-anywhere pe-5">{label}</span>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Field>
                    {editingCustomHost ? (
                        <div className="flex gap-2">
                            <Input
                                aria-label="Self-hosted PostHog URL"
                                className="min-w-0 flex-1"
                                placeholder="https://posthog.example.com"
                                value={customHost}
                                onChange={(event) => setCustomHost(event.target.value)}
                            />
                            <Button
                                variant="primary"
                                disabledReason={canonicalCustomHost ? null : 'Enter the address of your PostHog app'}
                                onClick={() => selectHost(canonicalCustomHost)}
                                data-attr="toolbar-extension-save-host"
                            >
                                Save
                            </Button>
                        </div>
                    ) : null}
                    <UsageDataSetting />
                </div>
            ) : null}
        </div>
    )
}
