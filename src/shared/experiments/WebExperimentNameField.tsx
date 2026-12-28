import { Field as KeaField } from 'kea-forms'

import { Field, FieldLabel, FieldError, Input } from '@posthog/quill'

export function WebExperimentNameField({
    placeholder,
    dataAttr,
}: {
    placeholder: string
    dataAttr?: string
}): JSX.Element {
    return (
        <KeaField name="name" noStyle>
            {({ id, value, error, onChangeEvent, onBlur }) => (
                <Field>
                    <FieldLabel htmlFor={id}>Experiment name</FieldLabel>
                    <Input
                        id={id}
                        aria-invalid={!!error}
                        placeholder={placeholder}
                        value={value ?? ''}
                        onChange={onChangeEvent}
                        onBlur={onBlur}
                        data-attr={dataAttr}
                    />
                    <FieldError>{error}</FieldError>
                </Field>
            )}
        </KeaField>
    )
}
