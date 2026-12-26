"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PlusIcon } from "@phosphor-icons/react"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { addContactAction, removeContactAction } from "@/lib/group-actions"
import { contactFields, type ContactFields } from "@/lib/group-fields"
import {
  ADD_CONTACT_ID,
  positionNames,
  positionsOf,
  type SupervisorGroupKind,
} from "@/lib/groups"

import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "./form-dialog"
import { RemoveRow } from "./remove-row"

type GroupProps = { groupId: string; kind: SupervisorGroupKind }

function ContactForm({ groupId, kind, save }: GroupProps & { save: SaveForm }) {
  const positions = positionsOf[kind]

  const { control, formState, handleSubmit, setError } = useForm<ContactFields>(
    {
      resolver: zodResolver(contactFields, undefined, { raw: true }),
      defaultValues: {
        name: "",
        email: "",
        // A department has only one, so there is nothing to choose.
        position: positions.length === 1 ? positions[0] : "",
        howChecked: "",
      },
    }
  )

  const submit = handleSubmit((values) =>
    save(
      () => addContactAction(groupId, values),
      (errors) => {
        for (const field of contactFields.keyof().options) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Add contact"
      busyButton="Adding…"
      onSubmit={submit}
    >
      <Controller
        name="name"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="Name" error={fieldState.error}>
            {(props) => (
              <Input
                {...field}
                {...props}
                autoComplete="off"
                className={controlClass}
              />
            )}
          </DialogField>
        )}
      />
      <Controller
        name="email"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="Email" error={fieldState.error}>
            {(props) => (
              <Input
                {...field}
                {...props}
                type="email"
                autoComplete="off"
                className={controlClass}
              />
            )}
          </DialogField>
        )}
      />
      <Controller
        name="position"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="Position" error={fieldState.error}>
            {(props) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger ref={field.ref} onBlur={field.onBlur} {...props}>
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent>
                  {positions.map((position) => (
                    <SelectItem key={position} value={position}>
                      {positionNames[position]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </DialogField>
        )}
      />
      <Controller
        name="howChecked"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            required
            label="How you checked them"
            error={fieldState.error}
          >
            {(props) => (
              <Textarea
                {...field}
                {...props}
                className="min-h-24 text-base md:text-base"
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

export function AddContact(group: GroupProps) {
  return (
    <FormDialog
      title="Add contact"
      trigger={
        <Button id={ADD_CONTACT_ID} variant="secondary" className="tile-action">
          <PlusIcon aria-hidden weight="bold" />
          Add contact
        </Button>
      }
    >
      {(save) => <ContactForm {...group} save={save} />}
    </FormDialog>
  )
}

export function RemoveContact({
  contactId,
  name,
  group,
  focusAfter,
}: {
  contactId: string
  name: string
  group: string
  focusAfter: string
}) {
  return (
    <RemoveRow
      rowId={contactId}
      name={name}
      consequence={`They no longer confirm supervisors for ${group}.`}
      remove={() => removeContactAction(contactId)}
      focusAfter={focusAfter}
    />
  )
}
