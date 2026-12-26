"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { SearchSelect } from "@imhogen/ui/components/search-select"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { departments, UNIVERSITY_LENGTH } from "@/lib/account-details"
import { addGroupAction, changeGroupAction } from "@/lib/group-actions"
import {
  associationFields,
  departmentFields,
  type AssociationFields,
  type DepartmentFields,
  type GroupFields,
} from "@/lib/group-fields"
import type { SaveResult } from "@/lib/run-change"
import { departmentUniversityOptions } from "@/lib/universities"

import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "./form-dialog"

type FormProps<Values> = {
  startsAs: Values
  button: string
  busyButton: string
  save: SaveForm
  send: (input: GroupFields) => Promise<SaveResult>
}

const adding = (what: string) => ({
  button: `Add ${what}`,
  busyButton: "Adding…",
  send: addGroupAction,
})

const changing = (groupId: string) => ({
  button: "Save",
  busyButton: "Saving…",
  send: (input: GroupFields) => changeGroupAction(groupId, input),
})

function DepartmentForm({
  startsAs,
  button,
  busyButton,
  save,
  send,
}: FormProps<DepartmentFields>) {
  const { control, formState, handleSubmit, setError } =
    useForm<DepartmentFields>({
      resolver: zodResolver(departmentFields, undefined, { raw: true }),
      defaultValues: startsAs,
    })

  const submit = handleSubmit((values) =>
    save(
      () => send({ ...values, kind: "department" }),
      (errors) => {
        for (const field of departmentFields.keyof().options) {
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
      button={button}
      busyButton={busyButton}
      onSubmit={submit}
    >
      <Controller
        name="university"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            required
            label="University / Organization"
            error={fieldState.error}
          >
            {(props) => (
              <SearchSelect
                {...field}
                id={props.id}
                options={departmentUniversityOptions}
                searchLabel="Search or type a name"
                maxLength={UNIVERSITY_LENGTH}
                required={props["aria-required"]}
                invalid={props["aria-invalid"]}
                describedBy={props["aria-describedby"]}
              />
            )}
          </DialogField>
        )}
      />
      <Controller
        name="department"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            required
            label="Engineering Department"
            error={fieldState.error}
          >
            {(props) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger ref={field.ref} onBlur={field.onBlur} {...props}>
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent>
                  {departments.map((department) => (
                    <SelectItem key={department} value={department}>
                      {department}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </DialogField>
        )}
      />
      <Controller
        name="emailDomains"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            required
            label="University email domains"
            error={fieldState.error}
          >
            {(props) => (
              <Input
                {...field}
                {...props}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="university.edu, uni.edu"
                className={controlClass}
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

function AssociationForm({
  startsAs,
  button,
  busyButton,
  save,
  send,
}: FormProps<AssociationFields>) {
  const { control, formState, handleSubmit, setError } =
    useForm<AssociationFields>({
      resolver: zodResolver(associationFields, undefined, { raw: true }),
      defaultValues: startsAs,
    })

  const submit = handleSubmit((values) =>
    save(
      () => send({ ...values, kind: "association" }),
      (errors) => {
        const message = errors.name?.[0]

        if (message) {
          setError("name", { message })
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button={button}
      busyButton={busyButton}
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
    </DialogForm>
  )
}

function AddButton({
  children,
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button variant="secondary" className="tile-action" {...props}>
      <PlusIcon aria-hidden weight="bold" />
      {children}
    </Button>
  )
}

export function AddDepartment() {
  return (
    <FormDialog
      title="Add department"
      addsToSearched
      trigger={<AddButton>Add department</AddButton>}
    >
      {(save) => (
        <DepartmentForm
          {...adding("department")}
          startsAs={{ university: "", department: "", emailDomains: "" }}
          save={save}
        />
      )}
    </FormDialog>
  )
}

export function AddAssociation() {
  return (
    <FormDialog
      title="Add association"
      addsToSearched
      trigger={<AddButton>Add association</AddButton>}
    >
      {(save) => (
        <AssociationForm
          {...adding("association")}
          startsAs={{ name: "" }}
          save={save}
        />
      )}
    </FormDialog>
  )
}

// The same dialog, filled in with what the group is now.
export function EditGroup({
  groupId,
  group,
}: {
  groupId: string
  group: GroupFields
}) {
  return (
    <FormDialog
      title={`Edit ${group.kind}`}
      trigger={
        <Button variant="outline">
          <PencilSimpleIcon aria-hidden />
          Edit
        </Button>
      }
    >
      {(save) =>
        group.kind === "department" ? (
          <DepartmentForm
            {...changing(groupId)}
            startsAs={{
              university: group.university,
              department: group.department,
              emailDomains: group.emailDomains,
            }}
            save={save}
          />
        ) : (
          <AssociationForm
            {...changing(groupId)}
            startsAs={{ name: group.name }}
            save={save}
          />
        )
      }
    </FormDialog>
  )
}
