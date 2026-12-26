"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PlusIcon } from "@phosphor-icons/react"
import type { ReactNode } from "react"
import {
  Controller,
  useForm,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form"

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
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { RoleTiles } from "@/components/projects/role-tiles"
import {
  kindNames,
  observerInvite,
  observerKinds,
  studentInvite,
  supervisorInvite,
  type ObserverInvite,
  type StudentInvite,
  type SupervisorInvite,
} from "@/lib/invitation-fields"
import {
  inviteObserverAction,
  inviteStudentAction,
  inviteSupervisorAction,
} from "@/lib/project-actions"

type FormProps = { projectId: string; save: SaveForm }

const sending = { button: "Send invitation", busyButton: "Sending…" }

function TextField<Values extends FieldValues>({
  control,
  name,
  label,
  type = "text",
  required = false,
  placeholder,
}: {
  control: Control<Values>
  name: FieldPath<Values>
  label: ReactNode
  type?: "text" | "email" | "tel"
  required?: boolean
  placeholder?: string
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <DialogField required={required} label={label} error={fieldState.error}>
          {(props) => (
            <Input
              {...field}
              {...props}
              type={type}
              placeholder={placeholder}
              autoComplete="off"
              className={controlClass}
            />
          )}
        </DialogField>
      )}
    />
  )
}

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
      <TextField
        control={control}
        name="phone"
        label={
          <>
            Phone / WhatsApp
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </>
        }
        type="tel"
        placeholder="+233 XX XXX XXXX"
      />
      <TextField required control={control} name="title" label={labels.title} />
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
}: {
  projectId: string
  buttonId: string
  // "Invite someone else" once somebody was asked.
  button: string
  labels: { email: string; title: string }
}) {
  return (
    <FormDialog
      title="Invite supervisor"
      trigger={<InviteButton id={buttonId}>{button}</InviteButton>}
    >
      {(save) => (
        <SupervisorForm projectId={projectId} labels={labels} save={save} />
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
