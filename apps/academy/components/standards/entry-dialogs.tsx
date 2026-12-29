"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react"
import { useEffect, useState } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { AskFirst } from "@/components/ask-first"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { useShownSave } from "@/components/portfolio/use-shown-save"
import { PickField } from "@/components/projects/pick-field"
import { TextField } from "@/components/projects/text-field"
import { removeButtonId } from "@/lib/groups"
import {
  ADD_ENTRY_ID,
  editButtonId,
  entryLabel,
  ownStandardFields,
  type LibraryEntry,
  type OwnStandardFields,
} from "@/lib/own-standards"
import type { SaveResult } from "@/lib/run-change"
import {
  addStandardAction,
  changeStandardAction,
  removeStandardAction,
} from "@/lib/standard-actions"

const kinds = [
  { value: "standard", label: "Standard" },
  { value: "method", label: "Method" },
]

const empty: OwnStandardFields = {
  kind: "",
  code: "",
  name: "",
  usedFor: "",
  text: "",
}

const optional = (label: string) => (
  <span>
    {label}{" "}
    <span className="font-normal text-muted-foreground">(optional)</span>
  </span>
)

// The same form for a new entry and for one that is there.
function EntryForm({
  starts,
  button,
  busyButton,
  send,
  save,
  tellChanges,
}: {
  starts: OwnStandardFields
  button: string
  busyButton: string
  send: (values: OwnStandardFields) => Promise<SaveResult>
  save: SaveForm
  tellChanges: (hasChanges: boolean) => void
}) {
  const shown = useShownSave()

  const { control, formState, handleSubmit, setError, trigger } =
    useForm<OwnStandardFields>({
      resolver: zodResolver(ownStandardFields, undefined, { raw: true }),
      defaultValues: starts,
    })

  const { isDirty, isSubmitted, isSubmitting } = formState

  useEffect(() => {
    tellChanges(isDirty)

    return () => tellChanges(false)
  }, [isDirty, tellChanges])

  const submit = handleSubmit((values) =>
    save(
      () => shown(() => send(values)),
      (errors) => {
        const wrong = ownStandardFields
          .keyof()
          .options.filter((field) => errors[field]?.[0])

        wrong.forEach((field, index) =>
          setError(
            field,
            { message: errors[field]![0] },
            { shouldFocus: index === 0 }
          )
        )
      }
    )
  )

  return (
    <DialogForm
      busy={isSubmitting}
      button={button}
      busyButton={busyButton}
      onSubmit={submit}
    >
      <PickField control={control} name="kind" label="Kind" options={kinds} />
      <div
        // Without a code the name is compared, so typing one can settle what was wrong
        // with the name.
        onInput={() => {
          if (isSubmitted) {
            void trigger("name")
          }
        }}
      >
        <TextField control={control} name="code" label={optional("Code")} />
      </div>
      <TextField control={control} name="name" label="Name" required />
      <TextField control={control} name="usedFor" label="Used for" required />
      <Controller
        name="text"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            label={optional("What it says")}
            error={fieldState.error}
          >
            {(props) => (
              <Textarea
                {...field}
                {...props}
                className="min-h-40 text-base md:text-base"
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

export function AddEntry({ workspaceId }: { workspaceId: string }) {
  const { saving, onClose } = useReadAgain()

  return (
    <FormDialog
      title="Add entry"
      isWide
      asksBeforeClosing
      onClose={onClose}
      trigger={
        <Button id={ADD_ENTRY_ID} variant="secondary" className="tile-action">
          <PlusIcon aria-hidden weight="bold" />
          Add entry
        </Button>
      }
    >
      {(save, _close, tellChanges) => (
        <EntryForm
          starts={empty}
          button="Add entry"
          busyButton="Adding…"
          send={(values) => addStandardAction(workspaceId, values)}
          save={saving(save)}
          tellChanges={tellChanges}
        />
      )}
    </FormDialog>
  )
}

// The form of the entry as it was when the dialog opened. The page may be read again
// behind it, and the save must still say which version was edited.
function EditForm({
  workspaceId,
  entry,
  save,
  tellChanges,
}: {
  workspaceId: string
  entry: LibraryEntry
  save: SaveForm
  tellChanges: (hasChanges: boolean) => void
}) {
  const [{ id, changedAt, kind, code, name, usedFor, text }] = useState(entry)

  return (
    <EntryForm
      starts={{ kind, code: code ?? "", name, usedFor, text: text ?? "" }}
      button="Save"
      busyButton="Saving…"
      send={(values) =>
        changeStandardAction({ workspaceId, entryId: id, changedAt }, values)
      }
      save={save}
      tellChanges={tellChanges}
    />
  )
}

export function EditEntry({
  workspaceId,
  entry,
}: {
  workspaceId: string
  entry: LibraryEntry
}) {
  const { saving, onClose } = useReadAgain()

  return (
    <FormDialog
      title="Edit entry"
      isWide
      asksBeforeClosing
      onClose={onClose}
      trigger={
        <Button
          id={editButtonId(entry.id)}
          variant="ghost"
          size="icon"
          aria-label={`Edit ${entryLabel(entry)}`}
        >
          <PencilSimpleIcon aria-hidden />
        </Button>
      }
    >
      {(save, _close, tellChanges) => (
        <EditForm
          workspaceId={workspaceId}
          entry={entry}
          save={saving(save)}
          tellChanges={tellChanges}
        />
      )}
    </FormDialog>
  )
}

export function RemoveEntry({
  workspaceId,
  entry,
  focusAfter,
}: {
  workspaceId: string
  entry: Pick<LibraryEntry, "id" | "code" | "name">
  // The id of what to go on to once this row is gone.
  focusAfter: string
}) {
  const label = entryLabel(entry)

  return (
    <AskFirst
      trigger={
        <Button
          id={removeButtonId(entry.id)}
          variant="ghost"
          size="icon"
          aria-label={`Remove ${label}`}
        >
          <TrashIcon aria-hidden />
        </Button>
      }
      title={`Remove ${label}?`}
      consequence="Teams no longer find it in Standards and methods."
      keep="Keep it"
      button="Remove"
      busyButton="Removing…"
      run={() => removeStandardAction(workspaceId, entry.id)}
      focusAfter={focusAfter}
      readAgain
    />
  )
}
