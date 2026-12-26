"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PlusIcon } from "@phosphor-icons/react"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  addListPersonAction,
  removeListPersonAction,
} from "@/lib/group-actions"
import {
  ADD_LIST_PERSON_ID,
  listNames,
  type SupervisorGroupKind,
} from "@/lib/groups"
import {
  listPersonFields,
  type ListPersonFields,
} from "@/lib/supervisor-fields"

import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "./form-dialog"
import { RemoveRow } from "./remove-row"

type GroupProps = { groupId: string; kind: SupervisorGroupKind }

function ListPersonForm({
  groupId,
  kind,
  save,
}: GroupProps & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<ListPersonFields>({
      resolver: zodResolver(listPersonFields, undefined, { raw: true }),
      defaultValues: { name: "", email: "", phone: "", title: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => addListPersonAction(groupId, values),
      (errors) => {
        for (const field of listPersonFields.keyof().options) {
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
      button={`Add ${listNames[kind].one}`}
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
        name="phone"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            label={
              <>
                Phone{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </>
            }
            error={fieldState.error}
          >
            {(props) => (
              <Input
                {...field}
                {...props}
                type="tel"
                autoComplete="off"
                placeholder="+233 XX XXX XXXX"
                className={controlClass}
              />
            )}
          </DialogField>
        )}
      />
      <Controller
        name="title"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            required
            label={listNames[kind].personTitle}
            error={fieldState.error}
          >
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
    </DialogForm>
  )
}

export function AddListPerson(group: GroupProps) {
  const label = `Add ${listNames[group.kind].one}`

  return (
    <FormDialog
      title={label}
      addsToSearched
      trigger={
        <Button
          id={ADD_LIST_PERSON_ID}
          variant="secondary"
          className="tile-action"
        >
          <PlusIcon aria-hidden weight="bold" />
          {label}
        </Button>
      }
    >
      {(save) => <ListPersonForm {...group} save={save} />}
    </FormDialog>
  )
}

export function RemoveListPerson({
  listPersonId,
  name,
  focusAfter,
}: {
  listPersonId: string
  name: string
  focusAfter: string
}) {
  return (
    <RemoveRow
      rowId={listPersonId}
      name={name}
      consequence="Teams they already supervise keep them."
      remove={() => removeListPersonAction(listPersonId)}
      focusAfter={focusAfter}
    />
  )
}
