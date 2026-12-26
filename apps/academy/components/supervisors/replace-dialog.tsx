"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
} from "react-hook-form"

import { OptionRow } from "@imhogen/ui/components/option-row"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { ReasonField } from "@/components/projects/reason-field"
import { PhoneField, TextField } from "@/components/projects/text-field"
import { StaffTick } from "@/components/supervisors/staff-tick"
import { useDecided } from "@/components/supervisors/use-decided"
import {
  asksStaff,
  givenReasons,
  replacementFieldNames,
  replacementFields,
  replacementReasonNames,
  SOMEONE_ELSE,
  type ReplacementForm,
  type SeenSupervisor,
} from "@/lib/replacement-fields"
import { replaceSupervisorAction } from "@/lib/supervisor-actions"
import { replaceButtonId } from "@/lib/supervisor-requests"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"

type Option = {
  value: string
  label: string
  // Said beside one that cannot be picked yet.
  waitsFor?: string
}

function PickField({
  control,
  name,
  label,
  options,
}: {
  control: Control<ReplacementForm>
  name: FieldPath<ReplacementForm> & ("reason" | "person")
  label: string
  options: Option[]
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <DialogField required label={label} error={fieldState.error}>
          {(props) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger ref={field.ref} onBlur={field.onBlur} {...props}>
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                {options.map(({ value, label: name, waitsFor }) => (
                  <SelectItem
                    key={value}
                    value={value}
                    disabled={waitsFor !== undefined}
                  >
                    <OptionRow label={name} meta={waitsFor} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </DialogField>
      )}
    />
  )
}

type Listed = { id: string; name: string; email: string }

// By name, and by email too for two people who share one.
const nameIn = (listed: Listed[], { name, email }: Listed) =>
  listed.filter((each) => each.name === name).length > 1
    ? `${name}, ${email}`
    : name

type Asked = {
  projectId: string
  // Academic Title, or Job title and company.
  titleLabel: string
  seen: SeenSupervisor
  listed: Listed[]
  staffDomains?: string[]
  isSilent: boolean
}

function ReplaceForm({
  projectId,
  titleLabel,
  seen,
  listed,
  staffDomains,
  isSilent,
  save,
}: Asked & { save: SaveForm }) {
  const asks = {
    reason: seen.replacementId === undefined,
    staffDomains,
    listedEmails: listed.map(({ email }) => email),
  }

  const { control, formState, handleSubmit, setError } =
    useForm<ReplacementForm>({
      resolver: zodResolver(replacementFields(asks), undefined, { raw: true }),
      defaultValues: {
        reason: "",
        details: "",
        // With nobody listed there is nothing to pick from.
        person: listed.length === 0 ? SOMEONE_ELSE : "",
        name: "",
        email: "",
        phone: "",
        title: "",
        isOnStaff: false,
      },
    })

  const [person, email] = useWatch({ control, name: ["person", "email"] })

  const submit = handleSubmit((values) =>
    save(
      () => replaceSupervisorAction(projectId, seen, values),
      (errors) => {
        for (const field of replacementFieldNames) {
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
      button="Replace and invite"
      busyButton="Replacing…"
      onSubmit={submit}
    >
      {asks.reason && (
        <>
          <PickField
            control={control}
            name="reason"
            label="Reason"
            options={givenReasons.map((reason) => ({
              value: reason,
              label: replacementReasonNames[reason],
              waitsFor:
                reason === "no_answer" && !isSilent
                  ? `After ${SILENT_AFTER_WORKING_DAYS} working days`
                  : undefined,
            }))}
          />
          <Controller
            name="details"
            control={control}
            render={({ field, fieldState }) => (
              <ReasonField
                label="What happened (the team does not see this)"
                field={field}
                error={fieldState.error}
              />
            )}
          />
        </>
      )}
      {listed.length > 0 && (
        <PickField
          control={control}
          name="person"
          label="New supervisor"
          options={[
            ...listed.map((each) => ({
              value: each.id,
              label: nameIn(listed, each),
            })),
            { value: SOMEONE_ELSE, label: "Someone else" },
          ]}
        />
      )}
      {person === SOMEONE_ELSE && (
        <>
          <TextField required control={control} name="name" label="Name" />
          <TextField
            required
            control={control}
            name="email"
            label="Email"
            type="email"
          />
          <PhoneField control={control} name="phone" label="Phone" />
          <TextField
            required
            control={control}
            name="title"
            label={titleLabel}
          />
          {asksStaff(asks, email) && (
            <StaffTick control={control} name="isOnStaff" />
          )}
        </>
      )}
    </DialogForm>
  )
}

// The button of a team's row that replaces its supervisor, or chooses somebody
// else while a replacement is open. Both ask in the same dialog.
export function ReplaceSupervisor({
  project,
  supervisor,
  focusAfter,
  ...asked
}: Asked & {
  project: string
  supervisor?: string
  focusAfter: string[]
}) {
  const { deciding, readAgain } = useDecided(focusAfter)
  const isChoosingAgain = asked.seen.replacementId !== undefined

  return (
    <FormDialog
      title={
        isChoosingAgain ? "Choose someone else?" : `Replace ${supervisor}?`
      }
      onClose={readAgain}
      trigger={
        <Button
          id={replaceButtonId(asked.projectId)}
          // Only a team with nobody needs one now.
          variant={supervisor ? "secondary" : "default"}
          aria-label={
            isChoosingAgain
              ? `Choose someone else for ${project}`
              : `Replace ${supervisor}`
          }
        >
          {isChoosingAgain ? "Choose someone else" : "Replace"}
        </Button>
      }
    >
      {(save) => <ReplaceForm {...asked} save={deciding(save)} />}
    </FormDialog>
  )
}
