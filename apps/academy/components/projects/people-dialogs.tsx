"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"
import {
  RadioGroup,
  RadioGroupItem,
} from "@imhogen/ui/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { AskFirst } from "@/components/ask-first"
import {
  DialogField,
  DialogForm,
  FormDialog,
  NOT_SAVED,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { RoleTiles } from "@/components/projects/role-tiles"
import { removeButtonId } from "@/lib/groups"
import {
  leaderFields,
  rolesFields,
  type LeaderFields,
  type RolesFields,
} from "@/lib/invitation-fields"
import {
  changeRolesAction,
  leaveProjectAction,
  nameLeaderAction,
  removePersonAction,
  sendAgainAction,
  withdrawInvitationAction,
  withdrawSupervisorAction,
} from "@/lib/project-actions"
import { yesNo, yesNoNames } from "@/lib/project-fields"
import type { TeamRole } from "@/lib/role-names"
import type { SaveResult } from "@/lib/run-change"

type Person = { projectId: string; personId: string; name: string }

type RolesProps = Person & { roles: TeamRole[]; isLeader: boolean }

function RolesForm({
  projectId,
  personId,
  roles,
  isLeader,
  save,
}: RolesProps & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } = useForm<RolesFields>({
    resolver: zodResolver(rolesFields(isLeader), undefined, { raw: true }),
    defaultValues: { roles },
  })

  const submit = handleSubmit((values) =>
    save(
      () => changeRolesAction(projectId, personId, values),
      (errors) =>
        errors.roles?.[0] && setError("roles", { message: errors.roles[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Save roles"
      busyButton="Saving…"
      onSubmit={submit}
    >
      {isLeader && (
        <p className="text-sm text-muted-foreground">
          Project Lead stays with this person.
        </p>
      )}
      <Controller
        name="roles"
        control={control}
        render={({ field: { ref, ...field }, fieldState }) => (
          <RoleTiles
            required={!isLeader}
            {...field}
            firstRef={ref}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
  )
}

export function ChangeRoles(person: RolesProps) {
  return (
    <FormDialog
      title={`Change the roles of ${person.name}`}
      trigger={
        <Button
          variant="secondary"
          size="sm"
          aria-label={`Change the roles of ${person.name}`}
        >
          Change roles
        </Button>
      }
    >
      {(save) => <RolesForm {...person} save={save} />}
    </FormDialog>
  )
}

const SIGNED_STAYS = "What they signed stays under their name."

export function RemovePerson({
  projectId,
  personId,
  name,
  focusAfter,
}: Person & { focusAfter: string }) {
  return (
    <AskFirst
      trigger={
        <Button
          id={removeButtonId(personId)}
          variant="secondary"
          size="sm"
          aria-label={`Remove ${name}`}
        >
          Remove
        </Button>
      }
      title={`Remove ${name} from the team?`}
      consequence={SIGNED_STAYS}
      keep="Keep them"
      button="Remove"
      busyButton="Removing…"
      run={() => removePersonAction(projectId, personId)}
      focusAfter={focusAfter}
    />
  )
}

export function LeaveProject({
  projectId,
  title,
}: {
  projectId: string
  title: string
}) {
  return (
    <AskFirst
      trigger={<Button variant="outline">Leave</Button>}
      title={`Leave ${title}?`}
      consequence="What you signed stays under your name."
      keep="Stay"
      button="Leave"
      busyButton="Leaving…"
      run={() => leaveProjectAction(projectId)}
    />
  )
}

// Sends an invitation's email again, and says so in place, or why it did not.
export function SendAgain({
  projectId,
  invitationId,
  name,
  size = "sm",
}: {
  projectId: string
  invitationId: string
  name: string
  // As the buttons beside it.
  size?: "sm" | "default"
}) {
  const [sending, setSending] = useState(false)
  const [answer, setAnswer] = useState<{ text: string; isRefused: boolean }>()

  async function send() {
    setSending(true)
    setAnswer(undefined)

    // A lost connection throws.
    const result = await sendAgainAction(projectId, invitationId).catch(
      (): SaveResult => ({ status: "refused", message: NOT_SAVED, errors: {} })
    )

    setSending(false)
    setAnswer(
      result.status === "saved"
        ? { text: "Sent.", isRefused: false }
        : { text: result.message ?? NOT_SAVED, isRefused: true }
    )
  }

  return (
    <>
      <Button
        variant="secondary"
        size={size}
        aria-label={`Send the invitation of ${name} again`}
        // Not disabled, which would lose the keyboard's place.
        aria-disabled={sending}
        onClick={() => {
          if (!sending) {
            void send()
          }
        }}
      >
        {sending ? "Sending…" : "Send again"}
      </Button>
      <p
        role="status"
        className={
          answer
            ? `order-last basis-full text-sm ${answer.isRefused ? "text-destructive" : "text-muted-foreground"}`
            : "sr-only"
        }
      >
        {answer?.text}
      </p>
    </>
  )
}

export function WithdrawInvitation({
  projectId,
  invitationId,
  name,
  focusAfter,
}: {
  projectId: string
  invitationId: string
  name: string
  focusAfter: string
}) {
  return (
    <AskFirst
      trigger={
        <Button
          id={removeButtonId(invitationId)}
          variant="secondary"
          size="sm"
          aria-label={`Withdraw the invitation of ${name}`}
        >
          Withdraw
        </Button>
      }
      title={`Withdraw the invitation of ${name}?`}
      consequence="They can no longer accept it."
      keep="Keep it"
      button="Withdraw"
      busyButton="Withdrawing…"
      run={() => withdrawInvitationAction(projectId, invitationId)}
      focusAfter={focusAfter}
    />
  )
}

export function WithdrawSupervisor({
  projectId,
  name,
  focusAfter,
}: {
  projectId: string
  name: string
  focusAfter: string
}) {
  return (
    <AskFirst
      trigger={<Button variant="secondary">Withdraw</Button>}
      title={`Withdraw ${name}?`}
      consequence="They no longer supervise this project, and a proposed calendar is a draft again."
      keep="Keep them"
      button="Withdraw"
      busyButton="Withdrawing…"
      run={() => withdrawSupervisorAction(projectId)}
      focusAfter={focusAfter}
    />
  )
}

type LeaderProps = {
  projectId: string
  leader: string
  students: { id: string; name: string }[]
}

function LeaderForm({
  projectId,
  leader,
  students,
  save,
}: LeaderProps & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } = useForm<LeaderFields>({
    resolver: zodResolver(leaderFields, undefined, { raw: true }),
    defaultValues: { leaderId: "", leaves: "yes", roles: [] },
  })

  const leaves = useWatch({ control, name: "leaves" })

  const submit = handleSubmit((values) =>
    save(
      () => nameLeaderAction(projectId, values),
      (errors) => {
        for (const field of ["leaderId", "leaves", "roles"] as const) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message })
          }
        }
      }
    )
  )

  const question = `${leader} leaves the team`

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Name the leader"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <Controller
        name="leaderId"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="New leader" error={fieldState.error}>
            {(props) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger ref={field.ref} onBlur={field.onBlur} {...props}>
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent>
                  {students.map(({ id, name }) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </DialogField>
        )}
      />
      <Controller
        name="leaves"
        control={control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <span aria-hidden className="text-sm font-medium">
              {question}
            </span>
            <RadioGroup
              aria-label={question}
              aria-required
              value={field.value}
              // Pressing the chosen one again keeps it.
              onValueChange={(next) => {
                if (next !== "") {
                  field.onChange(next)
                }
              }}
              className="grid grid-cols-2 gap-2"
            >
              {yesNo.map((each) => (
                <label key={each} className="tile-choice items-center p-3">
                  <RadioGroupItem value={each} aria-label={yesNoNames[each]} />
                  <span className="text-sm font-medium">
                    {yesNoNames[each]}
                  </span>
                </label>
              ))}
            </RadioGroup>
            {fieldState.error && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
      {leaves === "no" && (
        <Controller
          name="roles"
          control={control}
          render={({ field: { ref, ...field }, fieldState }) => (
            <RoleTiles
              required
              {...field}
              label={`Roles of ${leader}`}
              firstRef={ref}
              error={fieldState.error}
            />
          )}
        />
      )}
    </DialogForm>
  )
}

// The confirmed supervisor's button, for when the leader leaves or hands over.
export function NameLeader(props: LeaderProps) {
  return (
    <FormDialog
      title="Name a new leader"
      trigger={<Button variant="outline">Name a new leader</Button>}
    >
      {(save) => <LeaderForm {...props} save={save} />}
    </FormDialog>
  )
}
