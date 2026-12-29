"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { PickField, reasonOptions } from "@/components/projects/pick-field"
import { ReasonField } from "@/components/projects/reason-field"
import { PhoneField, TextField } from "@/components/projects/text-field"
import { StaffTick } from "@/components/supervisors/staff-tick"
import { useDecided } from "@/components/supervisors/use-decided"
import {
  asksStaff,
  replacementFieldNames,
  replacementFields,
  SOMEONE_ELSE,
  type ReplacementForm,
  type ReplaceStart,
} from "@/lib/replacement-fields"
import { replaceSupervisorAction } from "@/lib/supervisor-actions"
import { replaceButtonId } from "@/lib/supervisor-requests"

type Listed = ReplaceStart["listed"][number]

// By name, and by email too for two people who share one.
const nameIn = (listed: Listed[], { name, email }: Listed) =>
  listed.filter((each) => each.name === name).length > 1
    ? `${name}, ${email}`
    : name

type Asked = ReplaceStart & {
  projectId: string
  // Academic Title, or Job title and company.
  titleLabel: string
}

// Whom the form starts on: somebody the team suggested, or nobody. With nobody
// listed there is nothing to pick from.
function startsOn({ listed, suggested }: Pick<Asked, "listed" | "suggested">) {
  if (suggested?.listedId) {
    return { person: suggested.listedId, name: "", email: "" }
  }

  return {
    person: suggested || listed.length === 0 ? SOMEONE_ELSE : "",
    name: suggested?.name ?? "",
    email: suggested?.email ?? "",
  }
}

function ReplaceForm({
  projectId,
  titleLabel,
  seen,
  listed,
  staffDomains,
  isSilent,
  isChoosingAgain,
  asked,
  suggested,
  save,
}: Asked & { save: SaveForm }) {
  const asks = {
    reason: !isChoosingAgain,
    staffDomains,
    listedEmails: listed.map(({ email }) => email),
  }

  const { control, formState, handleSubmit, setError } =
    useForm<ReplacementForm>({
      resolver: zodResolver(replacementFields(asks), undefined, { raw: true }),
      defaultValues: {
        reason: asked?.reason ?? "",
        details: asked?.details ?? "",
        ...startsOn({ listed, suggested }),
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
            options={reasonOptions(isSilent)}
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
  isNeeded,
  focusAfter,
  ...team
}: Asked & {
  project: string
  supervisor?: string
  // Whether the team waits for somebody, as every row of the waiting list does.
  isNeeded: boolean
  focusAfter: string[]
}) {
  const { deciding, readAgain } = useDecided(focusAfter)
  const { isChoosingAgain } = team

  return (
    <FormDialog
      title={
        isChoosingAgain ? "Choose someone else?" : `Replace ${supervisor}?`
      }
      onClose={readAgain}
      trigger={
        <Button
          id={replaceButtonId(team.projectId)}
          variant={isNeeded ? "default" : "secondary"}
          // On two lines where one is too long: in a table, whose fixed column would
          // cover the others, and in a card on a small phone.
          className={
            isChoosingAgain
              ? "shrink whitespace-normal @xl:h-auto @xl:max-w-32 @xl:px-3 @xl:py-2"
              : undefined
          }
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
      {(save) => <ReplaceForm {...team} save={deciding(save)} />}
    </FormDialog>
  )
}
