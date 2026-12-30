"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PlusIcon } from "@phosphor-icons/react"
import { Controller, useForm } from "react-hook-form"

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
import { RoleTiles } from "@/components/projects/role-tiles"
import { PhoneField, TextField } from "@/components/projects/text-field"
import {
  coSupervisorInvite,
  kindNames,
  observerInvite,
  observerKinds,
  studentInvite,
  supervisorInvite,
  type CoSupervisorInvite,
  type ObserverInvite,
  type StudentInvite,
  type SupervisorInvite,
} from "@/lib/invitation-fields"
import {
  inviteCoSupervisorAction,
  inviteObserverAction,
  inviteStudentAction,
  inviteSupervisorAction,
} from "@/lib/project-actions"

type FormProps = { projectId: string; save: SaveForm }

const sending = { button: "Send invitation", busyButton: "Sending…" }

function StudentForm({ projectId, save }: FormProps) {
  const { control, formState, handleSubmit, setError } = useForm<StudentInvite>(
    {
      resolver: zodResolver(studentInvite, undefined, { raw: true }),
      defaultValues: { name: "", email: "", roles: [] },
    }
  )

  const submit = handleSubmit((values) =>
    save(
      () => inviteStudentAction(projectId, values),
      (errors) => {
        for (const field of studentInvite.keyof().options) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm {...sending} busy={formState.isSubmitting} onSubmit={submit}>
      <TextField required control={control} name="name" label="Student Name" />
      <TextField
        required
        control={control}
        name="email"
        label="Institutional Email"
        type="email"
      />
      <Controller
        name="roles"
        control={control}
        render={({ field: { ref, ...field }, fieldState }) => (
          <RoleTiles
            required
            {...field}
            firstRef={ref}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
  )
}

function SupervisorForm({
  projectId,
  labels,
  save,
}: FormProps & { labels: { email: string; title: string } }) {
  const { control, formState, handleSubmit, setError } =
    useForm<SupervisorInvite>({
      resolver: zodResolver(supervisorInvite, undefined, { raw: true }),
      defaultValues: { name: "", email: "", phone: "", title: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => inviteSupervisorAction(projectId, values),
      (errors) => {
        for (const field of supervisorInvite.keyof().options) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm {...sending} busy={formState.isSubmitting} onSubmit={submit}>
      <TextField
        required
        control={control}
        name="name"
        label="Supervisor Name"
      />
      <TextField
        required
        control={control}
        name="email"
        label={labels.email}
        type="email"
      />
      <PhoneField control={control} name="phone" label="Phone / WhatsApp" />
      <TextField required control={control} name="title" label={labels.title} />
    </DialogForm>
  )
}

function CoSupervisorForm({
  projectId,
  titleLabel,
  save,
}: FormProps & { titleLabel: string }) {
  const { control, formState, handleSubmit, setError } =
    useForm<CoSupervisorInvite>({
      resolver: zodResolver(coSupervisorInvite, undefined, { raw: true }),
      defaultValues: { name: "", email: "", title: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => inviteCoSupervisorAction(projectId, values),
      (errors) => {
        for (const field of coSupervisorInvite.keyof().options) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm {...sending} busy={formState.isSubmitting} onSubmit={submit}>
      <TextField required control={control} name="name" label="Name" />
      <TextField
        required
        control={control}
        name="email"
        label="Email"
        type="email"
      />
      <TextField required control={control} name="title" label={titleLabel} />
    </DialogForm>
  )
}

function ObserverForm({
  projectId,
  asksKind,
  save,
}: FormProps & { asksKind: boolean }) {
  const { control, formState, handleSubmit, setError } =
    useForm<ObserverInvite>({
      resolver: zodResolver(observerInvite, undefined, { raw: true }),
      defaultValues: {
        name: "",
        email: "",
        kind: asksKind ? undefined : "observer",
      },
    })

  const submit = handleSubmit((values) =>
    save(
      () => inviteObserverAction(projectId, values),
      (errors) => {
        for (const field of observerInvite.keyof().options) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm {...sending} busy={formState.isSubmitting} onSubmit={submit}>
      <TextField required control={control} name="name" label="Name" />
      <TextField
        required
        control={control}
        name="email"
        label="Email"
        type="email"
      />
      {asksKind && (
        <Controller
          name="kind"
          control={control}
          render={({ field, fieldState }) => (
            <DialogField required label="Kind" error={fieldState.error}>
              {(props) => (
                <Select
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                >
                  <SelectTrigger
                    ref={field.ref}
                    onBlur={field.onBlur}
                    {...props}
                  >
                    <SelectValue placeholder="Choose" />
                  </SelectTrigger>
                  <SelectContent>
                    {observerKinds.map((kind) => (
                      <SelectItem key={kind} value={kind}>
                        {kindNames[kind]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </DialogField>
          )}
        />
      )}
    </DialogForm>
  )
}

function InviteButton({
  variant = "secondary",
  children,
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      variant={variant}
      className={variant === "secondary" ? "tile-action" : undefined}
      {...props}
    >
      <PlusIcon aria-hidden weight="bold" />
      {children}
    </Button>
  )
}

export function InviteStudent({
  projectId,
  buttonId,
}: {
  projectId: string
  buttonId: string
}) {
  return (
    <FormDialog
      title="Invite student"
      trigger={<InviteButton id={buttonId}>Invite student</InviteButton>}
    >
      {(save) => <StudentForm projectId={projectId} save={save} />}
    </FormDialog>
  )
}

export function InviteSupervisor({
  projectId,
  buttonId,
  button,
  labels,
  isFirst = false,
}: {
  projectId: string
  buttonId: string
  // "Invite someone else" once somebody was asked.
  button: string
  labels: { email: string; title: string }
  // The main button of the page, while nobody supervises.
  isFirst?: boolean
}) {
  return (
    <FormDialog
      title="Invite supervisor"
      trigger={
        <InviteButton id={buttonId} variant={isFirst ? "default" : "secondary"}>
          {button}
        </InviteButton>
      }
    >
      {(save) => (
        <SupervisorForm projectId={projectId} labels={labels} save={save} />
      )}
    </FormDialog>
  )
}

export function InviteCoSupervisor({
  projectId,
  buttonId,
  titleLabel,
}: {
  projectId: string
  buttonId: string
  titleLabel: string
}) {
  return (
    <FormDialog
      title="Invite co-supervisor"
      trigger={<InviteButton id={buttonId}>Invite co-supervisor</InviteButton>}
    >
      {(save) => (
        <CoSupervisorForm
          projectId={projectId}
          titleLabel={titleLabel}
          save={save}
        />
      )}
    </FormDialog>
  )
}

export function InviteObserver({
  projectId,
  buttonId,
  asksKind,
}: {
  projectId: string
  buttonId: string
  // Only a student association's project has mentors.
  asksKind: boolean
}) {
  return (
    <FormDialog
      title="Invite observer"
      trigger={<InviteButton id={buttonId}>Invite observer</InviteButton>}
    >
      {(save) => (
        <ObserverForm projectId={projectId} asksKind={asksKind} save={save} />
      )}
    </FormDialog>
  )
}
