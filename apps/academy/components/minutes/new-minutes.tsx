"use client"

import { PlusIcon } from "@phosphor-icons/react"
import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  RadioGroup,
  RadioGroupItem,
} from "@imhogen/ui/components/ui/radio-group"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { createMinutesAction } from "@/lib/minutes-actions"
import {
  formNames,
  minutesForms,
  type MinutesFormCode,
} from "@/lib/minutes/form-names"
import type { MinutesPlace } from "@/lib/minutes/shown"

function FormChoice({
  projectId,
  place: { workbook, usual },
  save,
  onOpen,
}: {
  projectId: string
  place: MinutesPlace
  save: SaveForm
  onOpen: (minutesId: string) => void
}) {
  const [form, setForm] = useState<MinutesFormCode>(usual)
  const [busy, setBusy] = useState(false)

  async function create() {
    setBusy(true)
    await save(
      async () => {
        const made = await createMinutesAction({
          projectId,
          workbook,
          form,
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })

        if (made.status === "refused") {
          return { ...made, errors: {} }
        }

        onOpen(made.found.id)

        return { status: "saved" }
      },
      () => undefined
    )
    setBusy(false)
  }

  return (
    <DialogForm
      busy={busy}
      button="Create"
      busyButton="Creating…"
      onSubmit={() => void create()}
    >
      <RadioGroup
        aria-label="Form"
        value={form}
        onValueChange={(next) =>
          setForm(minutesForms.find((code) => code === next) ?? form)
        }
        className="grid gap-2"
      >
        {minutesForms.map((code) => (
          <label key={code} className="tile-choice items-center p-3">
            <RadioGroupItem value={code} aria-label={formNames[code]} />
            <span className="text-sm font-medium">{formNames[code]}</span>
          </label>
        ))}
      </RadioGroup>
    </DialogForm>
  )
}

// The six forms, with the usual one of the place ticked. Create makes the draft and
// opens it.
export const NewMinutes = ({
  projectId,
  place,
  onOpen,
}: {
  projectId: string
  place: MinutesPlace
  onOpen: (minutesId: string) => void
}) => (
  <FormDialog
    title="New minutes"
    trigger={
      <Button type="button" size="lg" className="h-12 px-6 text-base">
        <PlusIcon aria-hidden />
        New minutes
      </Button>
    }
  >
    {(save) => (
      <FormChoice
        projectId={projectId}
        place={place}
        save={save}
        onOpen={onOpen}
      />
    )}
  </FormDialog>
)
