"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PlusIcon } from "@phosphor-icons/react"
import { useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { TextField } from "@/components/projects/text-field"
import { removeButtonId } from "@/lib/groups"
import { clientInvite, type ClientInvite } from "@/lib/invitation-fields"
import { inviteClientAction, removeClientAction } from "@/lib/project-actions"

function ClientForm({
  projectId,
  save,
}: {
  projectId: string
  save: SaveForm
}) {
  const { control, formState, handleSubmit, setError } = useForm<ClientInvite>({
    resolver: zodResolver(clientInvite, undefined, { raw: true }),
    defaultValues: { name: "", email: "" },
  })

  const submit = handleSubmit((values) =>
    save(
      () => inviteClientAction(projectId, values),
      (errors) => {
        for (const field of clientInvite.keyof().options) {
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
      button="Send invitation"
      busyButton="Sending…"
      busy={formState.isSubmitting}
      onSubmit={submit}
    >
      <TextField required control={control} name="name" label="Name" />
      <TextField
        required
        control={control}
        name="email"
        label="Email"
        type="email"
      />
    </DialogForm>
  )
}

export function InviteClient({
  projectId,
  buttonId,
}: {
  projectId: string
  buttonId: string
}) {
  return (
    <FormDialog
      title="Invite client"
      trigger={
        <Button id={buttonId} variant="secondary" className="tile-action">
          <PlusIcon aria-hidden weight="bold" />
          Invite client
        </Button>
      }
    >
      {(save) => <ClientForm projectId={projectId} save={save} />}
    </FormDialog>
  )
}

export function RemoveClient({
  projectId,
  personId,
  name,
  focusAfter,
}: {
  projectId: string
  personId: string
  name: string
  focusAfter: string
}) {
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
      title={`Remove ${name}?`}
      consequence="They can no longer read this project."
      keep="Keep them"
      button="Remove"
      busyButton="Removing…"
      run={() => removeClientAction(projectId, personId)}
      focusAfter={focusAfter}
    />
  )
}
