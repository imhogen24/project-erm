"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { DatePicker } from "@imhogen/ui/components/date-picker"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogField,
  DialogForm,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { ChangeDialog } from "@/components/phases/change-dialog"
import { PickField } from "@/components/projects/pick-field"
import { ReasonField } from "@/components/projects/reason-field"
import { TickTiles } from "@/components/projects/tick-tiles"
import { roleNames } from "@/lib/role-names"
import { logFeedbackAction } from "@/lib/thesis-actions"
import {
  feedbackFields,
  feedbackSourceNames,
  feedbackSources,
  ownerRoles,
  type FeedbackFields,
} from "@/lib/thesis-feedback"

type Props = {
  projectId: string
  // Those that are not left out.
  chapters: { toolId: string; id: string; name: string }[]
  // The first day a target may be on.
  today: string
}

const sources = feedbackSources.map((value) => ({
  value,
  label: feedbackSourceNames[value],
}))

const owners = ownerRoles.map((role) => ({
  value: role,
  name: role,
  detail: roleNames[role],
}))

const fieldNames = [
  "comment",
  "saidBy",
  "chapters",
  "owners",
  "targetDate",
] as const

function LogForm({
  projectId,
  chapters,
  today,
  save,
}: Props & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<FeedbackFields>({
      resolver: zodResolver(
        feedbackFields({
          chapters: chapters.map(({ toolId }) => toolId),
          today,
        }),
        undefined,
        { raw: true }
      ),
      defaultValues: {
        comment: "",
        saidBy: "supervisor",
        chapters: [],
        owners: [],
        targetDate: "",
      },
    })

  const submit = handleSubmit((values) =>
    save(
      () => logFeedbackAction(projectId, values),
      (errors) => {
        for (const name of fieldNames) {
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
      button="Log feedback"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <Controller
        name="comment"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField label="Comment" field={field} error={fieldState.error} />
        )}
      />
      <PickField
        control={control}
        name="saidBy"
        label="Said by"
        options={sources}
      />
      <Controller
        name="chapters"
        control={control}
        render={({ field: { ref, ...field }, fieldState }) => (
          <TickTiles
            {...field}
            required
            label="Linked chapters"
            tiles={chapters.map(({ toolId, id, name }) => ({
              value: toolId,
              name: id,
              detail: name,
            }))}
            firstRef={ref}
            error={fieldState.error}
          />
        )}
      />
      <Controller
        name="owners"
        control={control}
        render={({ field: { ref, ...field }, fieldState }) => (
          <TickTiles
            {...field}
            required
            label="Owner"
            tiles={owners}
            firstRef={ref}
            error={fieldState.error}
          />
        )}
      />
      <Controller
        name="targetDate"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            label={
              <>
                Target close{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </>
            }
            error={fieldState.error}
          >
            {(props) => (
              <DatePicker
                id={props.id}
                value={field.value}
                onChange={field.onChange}
                invalid={props["aria-invalid"]}
                describedBy={props["aria-describedby"]}
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

// The supervisor writes down what was said about the thesis.
export function LogFeedback(props: Props) {
  return (
    <ChangeDialog
      title="Log feedback"
      trigger={<Button className="w-fit">Log feedback</Button>}
    >
      {(save) => <LogForm {...props} save={save} />}
    </ChangeDialog>
  )
}
