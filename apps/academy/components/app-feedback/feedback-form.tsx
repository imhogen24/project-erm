"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useState, type ReactNode } from "react"
import { Controller, useForm, useWatch, type Control } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Field, FieldError, FieldLabel } from "@imhogen/ui/components/ui/field"
import {
  RadioGroup,
  RadioGroupItem,
} from "@imhogen/ui/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { ScreenshotField } from "@/components/app-feedback/screenshot-field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { LookDock } from "@/components/look/dock"
import { FormBox, FormSection } from "@/components/projects/form-section"
import {
  appFeedbackParts,
  couldBeQuote,
  feedbackFields,
  feedbackPartNames,
  feedbackRoleNames,
  isContactRole,
  partOfTrack,
  RATING_STATEMENT,
  ratings,
  ratingText,
  type FeedbackChoices,
  type FeedbackForm as Values,
} from "@/lib/app-feedback"
import { sendFeedbackAction } from "@/lib/app-feedback-actions"
import { phaseTitle, routes } from "@/lib/project-routes"
import type { SaveResult } from "@/lib/run-change"

// A pick list cannot hold an empty answer, so this stands for none.
const NONE = "none"

const startOf = ({ roles }: FeedbackChoices): Values => {
  const only = roles.length === 1 ? roles[0] : undefined

  return {
    role: only?.role ?? "",
    projectId: "",
    groupId: only?.groups.length === 1 ? only.groups[0]!.id : "",
    part: "",
    phase: "",
    rating: "",
    worksWell: "",
    toImprove: "",
    fileId: "",
    allowsQuote: false,
  }
}

// SAFETY: the keys of the form's start are its fields.
const fieldsOf = (values: Values) => Object.keys(values) as (keyof Values)[]

type Choice = { value: string; label: string }

function Pick({
  name,
  label,
  required = false,
  control,
  choices,
  onPicked,
}: {
  name: "role" | "projectId" | "groupId" | "part" | "phase"
  label: string
  required?: boolean
  control: Control<Values, unknown, Values>
  choices: readonly Choice[]
  // For what follows from the pick.
  onPicked?: (value: string) => void
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState: { error } }) => (
        <Field data-invalid={error !== undefined}>
          <FieldLabel htmlFor={name}>
            {label}
            {required && " *"}
          </FieldLabel>
          <Select
            value={field.value || (required ? "" : NONE)}
            onValueChange={(picked) => {
              const value = picked === NONE ? "" : picked

              field.onChange(value)
              onPicked?.(value)
            }}
          >
            <SelectTrigger
              ref={field.ref}
              id={name}
              onBlur={field.onBlur}
              aria-required={required || undefined}
              aria-invalid={error !== undefined}
              aria-describedby={error && `${name}-error`}
            >
              <SelectValue placeholder="Choose" />
            </SelectTrigger>
            <SelectContent>
              {choices.map((choice) => (
                <SelectItem key={choice.value} value={choice.value}>
                  {choice.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {error && <FieldError id={`${name}-error`} errors={[error]} />}
        </Field>
      )}
    />
  )
}

// What a person thinks of Academy. `hasQuotes` is whether words of it can be published.
export function FeedbackForm({
  choices,
  hasQuotes,
  beside,
}: {
  choices: FeedbackChoices
  hasQuotes: boolean
  // What stands at the right of the fields, and under them on a phone.
  beside: ReactNode
}) {
  const [formId, setFormId] = useState(() => crypto.randomUUID())
  const [message, setMessage] = useState<string>()
  const [refusal, setRefusal] = useState<string>()
  const [isUploading, setIsUploading] = useState(false)

  const { control, formState, ...form } = useForm<Values, unknown, Values>({
    resolver: zodResolver(feedbackFields, undefined, { raw: true }),
    defaultValues: startOf(choices),
  })

  const { setValue, subscribe } = form
  const isSending = formState.isSubmitting

  const [role, projectId, groupId, part, worksWell] = useWatch({
    control,
    name: ["role", "projectId", "groupId", "part", "worksWell"],
  })

  // The last answer to Send is about what stood there then.
  useEffect(
    () =>
      subscribe({
        formState: { values: true },
        callback: () => {
          setMessage(undefined)
          setRefusal(undefined)
        },
      }),
    [subscribe]
  )

  const isAboutGroup = isContactRole(role)
  const chosen = choices.roles.find((each) => each.role === role)
  const project = chosen?.projects.find(({ id }) => id === projectId)

  const phases =
    project && part === partOfTrack(project.track)
      ? routes[project.track].phases
      : []

  const mayQuote = hasQuotes && couldBeQuote({ worksWell, projectId, groupId })

  // A yes never comes back by itself with the words it was about.
  useEffect(() => {
    if (!mayQuote) {
      setValue("allowsQuote", false)
    }
  }, [mayQuote, setValue])

  // Puts an answer that follows from another, and takes away what was wrong with it.
  const follow = (field: "projectId" | "groupId" | "part", value: string) =>
    setValue(field, value, { shouldValidate: formState.isSubmitted })

  async function send(values: Values) {
    // A lost connection throws.
    const result = await sendFeedbackAction(formId, values).catch(
      (): SaveResult => ({ status: "refused", message: NOT_SAVED, errors: {} })
    )

    if (result.status === "saved") {
      form.reset(startOf(choices))
      setFormId(crypto.randomUUID())
      setMessage("Sent. Thank you.")

      return
    }

    const wrong = fieldsOf(values).filter((field) => result.errors[field]?.[0])

    for (const [index, field] of wrong.entries()) {
      form.setError(
        field,
        { message: result.errors[field]?.[0] },
        { shouldFocus: index === 0 }
      )
    }

    setRefusal(result.message ?? (wrong.length === 0 ? NOT_SAVED : undefined))
  }

  const submit = form.handleSubmit(send)

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()

        if (!isSending && !isUploading) {
          void submit()
        }
      }}
    >
      <div className="look-columns">
        <FormBox>
          <FormSection title="What it is about">
            <Pick
              name="role"
              label="Your role"
              required
              control={control}
              choices={choices.roles.map((each) => ({
                value: each.role,
                label: feedbackRoleNames[each.role],
              }))}
              onPicked={(value) => {
                const next = choices.roles.find((each) => each.role === value)

                follow("projectId", "")
                follow(
                  "groupId",
                  next?.groups.length === 1 ? next.groups[0]!.id : ""
                )
                setValue("phase", "")
              }}
            />
            {isAboutGroup ? (
              <Pick
                name="groupId"
                label="Department or association"
                required
                control={control}
                choices={(chosen?.groups ?? []).map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
              />
            ) : chosen ? (
              <Pick
                name="projectId"
                label="Project"
                control={control}
                choices={[
                  { value: NONE, label: "No project" },
                  ...(chosen?.projects ?? []).map(({ id, title, code }) => ({
                    value: id,
                    label: `${title}, ${code}`,
                  })),
                ]}
                onPicked={(value) => {
                  const picked = chosen?.projects.find(({ id }) => id === value)

                  setValue("phase", "")

                  if (picked) {
                    follow("part", partOfTrack(picked.track))
                  }
                }}
              />
            ) : null}
            <Pick
              name="part"
              label="Part of Academy"
              required
              control={control}
              choices={appFeedbackParts.map((value) => ({
                value,
                label: feedbackPartNames[value],
              }))}
              onPicked={() => setValue("phase", "")}
            />
            {phases.length > 0 && (
              <Pick
                name="phase"
                label="Phase"
                control={control}
                choices={[
                  { value: NONE, label: "No phase" },
                  ...phases.map((phase) => ({
                    value: phase.workbook,
                    label: phaseTitle(phase),
                  })),
                ]}
              />
            )}
          </FormSection>
          <FormSection title="What you think">
            <Controller
              name="rating"
              control={control}
              render={({ field, fieldState: { error } }) => (
                <Field data-invalid={error !== undefined}>
                  <span aria-hidden className="look-label">
                    {RATING_STATEMENT} *
                  </span>
                  <RadioGroup
                    aria-label={RATING_STATEMENT}
                    aria-required
                    aria-invalid={error !== undefined}
                    aria-describedby={error && "rating-error"}
                    value={field.value}
                    // Pressing the chosen one again keeps it.
                    onValueChange={(value) => {
                      if (value !== "") {
                        field.onChange(value)
                      }
                    }}
                    className="gap-2"
                  >
                    {ratings.map(({ value }, index) => (
                      <label
                        key={value}
                        htmlFor={`rating-${value}`}
                        className="tile-choice items-center p-3"
                      >
                        <RadioGroupItem
                          ref={index === 0 ? field.ref : undefined}
                          id={`rating-${value}`}
                          value={String(value)}
                          aria-label={ratingText(value)}
                          aria-invalid={error !== undefined}
                        />
                        <span className="look-label tabular-nums">
                          {ratingText(value)}
                        </span>
                      </label>
                    ))}
                  </RadioGroup>
                  {error && <FieldError id="rating-error" errors={[error]} />}
                </Field>
              )}
            />
            {(
              [
                ["worksWell", "What works well"],
                ["toImprove", "What needs to improve"],
              ] as const
            ).map(([name, label]) => (
              <Controller
                key={name}
                name={name}
                control={control}
                render={({ field, fieldState: { error } }) => (
                  <Field data-invalid={error !== undefined}>
                    <FieldLabel htmlFor={name}>{label}</FieldLabel>
                    <Textarea
                      {...field}
                      id={name}
                      onChange={(event) => {
                        field.onChange(event)

                        // One of the two is enough, so writing in one puts both right.
                        if (formState.isSubmitted) {
                          void form.trigger(["worksWell", "toImprove"])
                        }
                      }}
                      aria-invalid={error !== undefined}
                      aria-describedby={error && `${name}-error`}
                      className="look-long-text"
                    />
                    {error && (
                      <FieldError id={`${name}-error`} errors={[error]} />
                    )}
                  </Field>
                )}
              />
            ))}
            <ScreenshotField
              // Empty again with the next form.
              key={formId}
              label="Screenshot"
              error={formState.errors.fileId?.message}
              onChange={(fileId) => {
                setValue("fileId", fileId)
                form.clearErrors("fileId")
              }}
              onSending={setIsUploading}
            />
            {mayQuote && (
              <Controller
                name="allowsQuote"
                control={control}
                render={({ field, fieldState: { error } }) => (
                  <Field data-invalid={error !== undefined}>
                    <label
                      htmlFor="allowsQuote"
                      className="tile-choice items-start p-3"
                    >
                      <Checkbox
                        ref={field.ref}
                        id="allowsQuote"
                        checked={field.value}
                        onCheckedChange={(checked) =>
                          field.onChange(checked === true)
                        }
                        onBlur={field.onBlur}
                        aria-describedby={error && "allowsQuote-error"}
                      />
                      <span className="look-text-small min-w-0">
                        Show what I wrote under “What works well” as a quote on
                        the Academy website, with my role and institution and
                        never my name. If my team shares its portfolio page, the
                        quote links to it.
                      </span>
                    </label>
                    {error && (
                      <FieldError id="allowsQuote-error" errors={[error]} />
                    )}
                  </Field>
                )}
              />
            )}
          </FormSection>
        </FormBox>
        {beside}
      </div>
      <LookDock message={message} refusal={refusal}>
        {/* Keeps the focus while it works. */}
        <Button type="submit" aria-disabled={isSending || isUploading}>
          {isSending ? "Sending…" : isUploading ? "Uploading…" : "Send"}
        </Button>
      </LookDock>
    </form>
  )
}
