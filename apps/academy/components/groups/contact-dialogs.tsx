"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PlusIcon, TrashIcon } from "@phosphor-icons/react"
import { useEffect, useRef, useState, useTransition } from "react"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@imhogen/ui/components/ui/alert-dialog"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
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
  removeContactId,
  type SupervisorGroupKind,
} from "@/lib/groups"
import type { SaveResult } from "@/lib/run-change"

import {
  DialogField,
  DialogForm,
  FormDialog,
  NOT_SAVED,
  type SaveForm,
} from "./form-dialog"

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
          <DialogField label="Name" error={fieldState.error}>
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
          <DialogField label="Email" error={fieldState.error}>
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
          <DialogField label="Position" error={fieldState.error}>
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
          <DialogField label="How you checked them" error={fieldState.error}>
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

// The bin of a contact's row, which asks first. It stays open until they are
// gone, and says so when they could not be removed.
export function RemoveContact({
  contactId,
  name,
  group,
  focusAfter,
}: {
  contactId: string
  name: string
  group: string
  // The id of the button to go on to once this row is gone.
  focusAfter: string
}) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState<string>()
  const [removing, startRemoving] = useTransition()
  const leaving = useRef(false)

  // The bin that opened the question goes with its row, so focus moves on from
  // it. After the dialog has let go of it, hence the wait.
  useEffect(
    () => () => {
      if (leaving.current) {
        setTimeout(() => document.getElementById(focusAfter)?.focus())
      }
    },
    [focusAfter]
  )

  function remove() {
    setMessage(undefined)
    leaving.current = true
    startRemoving(async () => {
      // A lost connection throws.
      const result = await removeContactAction(contactId).catch(
        (): SaveResult => ({
          status: "refused",
          message: NOT_SAVED,
          errors: {},
        })
      )

      if (result.status === "saved") {
        setOpen(false)
      } else {
        leaving.current = false
        setMessage(result.message)
      }
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!removing) {
          setOpen(next)
          setMessage(undefined)
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          id={removeContactId(contactId)}
          variant="ghost"
          size="icon"
          aria-label={`Remove ${name}`}
        >
          <TrashIcon aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            They no longer confirm supervisors for {group}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {message && (
          <FieldError role="alert" className="text-sm">
            {message}
          </FieldError>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={removing}>Keep them</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={removing}
            onClick={(event) => {
              event.preventDefault()
              remove()
            }}
          >
            {removing ? "Removing…" : "Remove"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
