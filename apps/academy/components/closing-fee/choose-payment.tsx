"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useRef } from "react"
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldValues,
  type Path,
} from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"
import {
  RadioGroup,
  RadioGroupItem,
} from "@imhogen/ui/components/ui/radio-group"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import {
  changePaymentAction,
  startPaymentAction,
} from "@/lib/closing-fee-actions"
import {
  closingChoice,
  payingWayNames,
  payingWays,
  type ClosingChoice,
  type ClosingPurchase,
  type ClosingQuestions,
} from "@/lib/closing-choice"
import { feeOf, pesewasText, purchaseNames } from "@/lib/closing-payment"
import { splitText } from "@/lib/closing-shares"

import { PAY_ID } from "./pay-buttons"

type Option = { value: string; name: string; detail?: string }

// One question with an answer to pick, each a tile over the whole width.
export function PickOne<Values extends FieldValues>({
  control,
  name,
  label,
  options,
  note,
}: {
  control: Control<Values>
  name: Path<Values>
  label: string
  options: readonly Option[]
  // Under the answers: what follows from the one that is picked.
  note?: string
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <span aria-hidden className="text-sm font-medium">
            {label}
          </span>
          <RadioGroup
            aria-label={label}
            aria-required
            aria-invalid={fieldState.invalid}
            aria-describedby={fieldState.error && `${name}-error`}
            value={field.value ?? ""}
            // Pressing the chosen one again keeps it.
            onValueChange={(next) => {
              if (next !== "") {
                field.onChange(next)
              }
            }}
            className="grid gap-2"
          >
            {options.map(({ value, name: text, detail }, place) => (
              <label key={value} className="tile-choice items-start p-3">
                <RadioGroupItem
                  value={value}
                  ref={place === 0 ? field.ref : undefined}
                  aria-invalid={fieldState.invalid}
                  className="mt-0.5"
                />
                <span className="flex min-w-0 flex-col gap-0.5 text-sm">
                  <span className="font-medium">{text}</span>
                  {detail && (
                    <span className="text-muted-foreground">{detail}</span>
                  )}
                </span>
              </label>
            ))}
          </RadioGroup>
          {note !== undefined && (
            <p aria-live="polite" className="text-sm text-muted-foreground">
              {note}
            </p>
          )}
          {fieldState.error && (
            <FieldError id={`${name}-error`} errors={[fieldState.error]} />
          )}
        </Field>
      )}
    />
  )
}

type Asked = {
  questions: ClosingQuestions
  // Set when the payment was started already.
  chosen?: ClosingChoice
}

function ChoiceForm({
  questions: { bought, students },
  chosen,
  run,
  save,
}: Asked & {
  run: (choice: ClosingChoice) => ReturnType<typeof startPaymentAction>
  save: SaveForm
}) {
  const { control, formState, handleSubmit, setError } = useForm<ClosingChoice>(
    {
      resolver: zodResolver(closingChoice),
      // Nothing is picked for the leader. What is not asked has only one answer.
      defaultValues: {
        bought: bought
          ? bought.find((each) => each === chosen?.bought)
          : "project",
        how: students ? chosen?.how : "one",
      },
    }
  )

  // Undefined until something is picked.
  const picked: ClosingPurchase | undefined = useWatch({
    control,
    name: "bought",
  })

  const submit = handleSubmit((values) =>
    save(
      () => run(values),
      (errors) => {
        for (const field of ["bought", "how"] as const) {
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
      button="Continue"
      busyButton="Saving…"
      onSubmit={submit}
    >
      {bought && (
        <PickOne
          control={control}
          name="bought"
          label="What do you pay for?"
          options={bought.map((value) => ({
            value,
            name: purchaseNames[value],
            detail: pesewasText(feeOf(value)),
          }))}
        />
      )}
      {students && (
        <PickOne
          control={control}
          name="how"
          label="How do you pay?"
          options={payingWays.map((value) => ({
            value,
            name: payingWayNames[value],
            // Known once it is known what they pay for.
            detail:
              value === "split" && picked
                ? splitText(students, feeOf(picked))
                : undefined,
          }))}
        />
      )}
    </DialogForm>
  )
}

// The leader's button that starts the payment, or changes what was chosen, with what
// there is to choose. Once started, the button is gone and the focus goes on to Pay.
export function ChoosePayment({
  projectId,
  quiet = false,
  ...asked
}: Asked & { projectId: string; quiet?: boolean }) {
  const isStarting = asked.chosen === undefined
  const leaving = useRef(false)

  // After the dialog has let go of the focus, hence the wait.
  useEffect(
    () => () => {
      if (leaving.current) {
        setTimeout(() => document.getElementById(PAY_ID)?.focus())
      }
    },
    []
  )

  async function run(choice: ClosingChoice) {
    if (!isStarting) {
      return changePaymentAction(projectId, choice)
    }

    leaving.current = true

    try {
      const result = await startPaymentAction(projectId, choice)

      leaving.current = result.status === "saved"

      return result
    } catch (error) {
      leaving.current = false

      throw error
    }
  }

  return (
    <FormDialog
      trigger={
        <Button variant={isStarting && !quiet ? "default" : "secondary"}>
          {isStarting ? "Start payment" : "Change"}
        </Button>
      }
      title={isStarting ? "Start payment" : "Change the payment"}
    >
      {(save) => <ChoiceForm {...asked} run={run} save={save} />}
    </FormDialog>
  )
}
