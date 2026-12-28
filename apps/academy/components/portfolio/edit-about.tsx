"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { ReasonField } from "@/components/projects/reason-field"
import { aboutFields, type AboutFields } from "@/lib/portfolio"
import { saveAboutAction } from "@/lib/portfolio-actions"

import { useShownSave } from "./use-shown-save"

type Props = {
  projectId: string
  revision: number
  // What the form starts with.
  text: string
}

function AboutForm({
  projectId,
  revision,
  text,
  save,
}: Props & { save: SaveForm }) {
  // The page this text was read from, also when it is read again behind the dialog.
  const [seen] = useState(revision)
  const untilShown = useShownSave()

  const { control, formState, handleSubmit, setError } = useForm<AboutFields>({
    resolver: zodResolver(aboutFields, undefined, { raw: true }),
    defaultValues: { about: text },
  })

  const submit = handleSubmit((values) =>
    save(
      () => untilShown(() => saveAboutAction(projectId, seen, values)),
      ({ about }) => about?.[0] && setError("about", { message: about[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Save"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <Controller
        name="about"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            required={false}
            label={
              <>
                Text{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </>
            }
            field={field}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
  )
}

export function EditAbout(props: Props) {
  const { saving, onClose } = useReadAgain()

  return (
    <FormDialog
      isWide
      title="About the project"
      onClose={onClose}
      trigger={
        <Button variant="secondary" aria-label="Edit about the project">
          Edit
        </Button>
      }
    >
      {(save) => <AboutForm {...props} save={saving(save)} />}
    </FormDialog>
  )
}
