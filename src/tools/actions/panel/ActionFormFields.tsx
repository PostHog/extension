import { Field as KeaField, Group } from 'kea-forms'

import { IconPlus } from '@posthog/icons'
import { Button, Field, FieldError, FieldLabel, Input, Separator } from '@posthog/quill'

import { ActionStepForm } from '~/tools/actions/types'

import { ActionStepEditor } from './ActionStepEditor'

interface ActionFormFieldsProps {
    steps?: ActionStepForm[]
    inspectingElement: number | null
    onInspect: (index: number | null) => void
    onEditSelector: (index: number) => void
    onChangeSteps: (steps: ActionStepForm[]) => void
    placeholder: string
    nameDataAttr?: string
    addStepDataAttr?: string
}

export function ActionFormFields({
    steps = [],
    inspectingElement,
    onInspect,
    onEditSelector,
    onChangeSteps,
    placeholder,
    nameDataAttr,
    addStepDataAttr,
}: ActionFormFieldsProps): JSX.Element {
    return (
        <div className="flex flex-col gap-2">
            <KeaField name="name" noStyle>
                {({ value, id, error, onChangeEvent, onBlur }) => (
                    <Field>
                        <FieldLabel htmlFor={id}>What did your user do?</FieldLabel>
                        <Input
                            id={id}
                            value={value ?? ''}
                            aria-invalid={!!error}
                            placeholder={placeholder}
                            className="action-title-field"
                            onKeyDown={(event) => event.stopPropagation()}
                            onFocus={(event) => event.stopPropagation()}
                            onChange={(event) => {
                                event.stopPropagation()
                                onChangeEvent(event)
                            }}
                            onBlur={(event) => {
                                event.stopPropagation()
                                onBlur()
                            }}
                            data-attr={nameDataAttr}
                        />
                        <FieldError>{error}</FieldError>
                    </Field>
                )}
            </KeaField>
            {steps.map((step, index) => (
                <Group key={index} name={['steps', index]}>
                    <Separator />
                    <ActionStepEditor
                        step={step}
                        index={index}
                        inspecting={inspectingElement === index}
                        onInspect={() => onInspect(inspectingElement === index ? null : index)}
                        onEditSelector={() => onEditSelector(index)}
                        onRemove={() => onChangeSteps(steps.filter((_, i) => i !== index))}
                    />
                </Group>
            ))}
            <Button variant="outline" onClick={() => onChangeSteps([...steps, {}])} data-attr={addStepDataAttr}>
                <IconPlus />
                {steps.length === 0 ? 'Add an element' : 'Add another element'}
            </Button>
        </div>
    )
}
