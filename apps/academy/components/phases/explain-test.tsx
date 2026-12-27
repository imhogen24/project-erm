"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { DialogForm, type SaveForm } from "@/components/groups/form-dialog"
import { ChangeDialog } from "@/components/phases/change-dialog"
import { ReasonField } from "@/components/projects/reason-field"
import { testTitle } from "@/lib/failed-tests"
import { explainTestAction } from "@/lib/phase-actions"
import { explainTestFields, type ExplainTestFields } from "@/lib/phase-fields"

type Props = {
  projectId: string
  workbook: string
  test: { id: string; name: string; why?: string; next?: string }
}

const questions = [
  { name: "why", label: "Why did it fail, or why was it not run?" },
  { name: "next", label: "What should be done next?" },
] as const

function ExplainForm({
  projectId,
  workbook,
  test: { id, why = "", next = "" },
  save,
}: Props & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<ExplainTestFields>({
      resolver: zodResolver(explainTestFields, undefined, { raw: true }),
      defaultValues: { why, next },
    })

  const submit = handleSubmit((values) =>
    save(
      () => explainTestAction({ projectId, workbook }, id, values),
      (errors) => {
        for (const { name } of questions) {
          const message = errors[name]?.[0]

          if (message) {
            setError(name, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Save"
      busyButton="Saving…"
      onSubmit={submit}
    >
      {questions.map(({ name, label }) => (
        <Controller
          key={name}
          name={name}
          control={control}
          render={({ field, fieldState }) => (
            <ReasonField label={label} field={field} error={fieldState.error} />
          )}
        />
      ))}
    </DialogForm>
  )
}

// Asks why a test failed, or was not run, and what should be done next. It starts from
// what was written before.
export function ExplainTest(props: Props) {
  const { test } = props

  return (
    <ChangeDialog
      title={testTitle(test)}
      trigger={
        <Button
          variant="secondary"
          className="w-fit"
          aria-label={`Explain ${test.id}`}
        >
          Explain
        </Button>
      }
    >
      {(save) => <ExplainForm {...props} save={save} />}
    </ChangeDialog>
  )
}
