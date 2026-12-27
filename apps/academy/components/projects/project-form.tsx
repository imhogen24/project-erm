"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useState, type ReactNode } from "react"
import { Controller, useForm, useWatch, type Control } from "react-hook-form"

import { DatePicker } from "@imhogen/ui/components/date-picker"
import { SearchSelect } from "@imhogen/ui/components/search-select"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@imhogen/ui/components/ui/alert-dialog"
import { Button } from "@imhogen/ui/components/ui/button"
import { Field, FieldError, FieldLabel } from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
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
import { NOT_SAVED } from "@/components/groups/form-dialog"
import {
  FormSection,
  questions,
  sectionTitles,
} from "@/components/projects/form-section"
import { RouteAnswer } from "@/components/projects/route-answer"
import { RouteSummary } from "@/components/projects/route-summary"
import { changeFormAction, createProjectAction } from "@/lib/project-actions"
import {
  academicLevelNames,
  academicLevels,
  GROUP_NAME_LENGTH,
  isOutputOpen,
  isResearchFirstOpen,
  outputNames,
  projectFields,
  projectFormFields,
  projectOutputs,
  teamKinds,
  yesNo,
  yesNoNames,
  type ProjectForm as Values,
  type ProjectRules,
} from "@/lib/project-fields"
import {
  routes,
  trackOf,
  type RouteAnswers,
  type ServiceTrack,
} from "@/lib/project-routes"
import type { SaveResult } from "@/lib/run-change"
import { teamKindNames } from "@/lib/supervisor-requests"

const fieldClass = "bg-background text-base md:text-base"

const errorId = (name: string) => `${name}-error`

type Name = keyof Values

type Shown = {
  id: string
  invalid: boolean
  describedBy: string | undefined
}

// One question, all of them required: its label, its control and what is wrong with it. A question
// answered by tiles names its group, not one control.
function Question({
  name,
  label,
  control,
  isGroup = false,
  children,
}: {
  name: Name
  label: string
  control: Control<Values>
  isGroup?: boolean
  children: (
    field: {
      value: string
      onChange: (value: string) => void
      onBlur: () => void
      ref: (element: HTMLElement | null) => void
    },
    shown: Shown
  ) => ReactNode
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState: { error } }) => (
        <Field data-invalid={error !== undefined}>
          {isGroup ? (
            <span aria-hidden className="text-sm font-medium">
              {label} *
            </span>
          ) : (
            <FieldLabel htmlFor={name} className="text-sm">
              {label} *
            </FieldLabel>
          )}
          {children(field, {
            id: name,
            invalid: error !== undefined,
            describedBy: error ? errorId(name) : undefined,
          })}
          {error && <FieldError id={errorId(name)} errors={[error]} />}
        </Field>
      )}
    />
  )
}

type Choice = { value: string; label: string; isOpen?: boolean }

// One of a few answers, each a tile. One that cannot be picked yet says so.
function Tiles({
  label,
  value,
  choices,
  shown: { id, invalid, describedBy },
  onChange,
  firstRef,
}: {
  label: string
  value: string
  choices: Choice[]
  shown: Shown
  onChange: (value: string) => void
  firstRef: (element: HTMLElement | null) => void
}) {
  const first = choices.find(({ isOpen = true }) => isOpen)?.value

  return (
    <RadioGroup
      aria-label={label}
      aria-invalid={invalid}
      aria-required
      aria-describedby={describedBy}
      value={value}
      onValueChange={(next) => {
        // Pressing the chosen one again keeps it.
        if (next !== "") {
          onChange(next)
        }
      }}
      className="grid gap-2 sm:grid-cols-2"
    >
      {choices.map((choice) => {
        const { isOpen = true } = choice

        return (
          <label key={choice.value} className="tile-choice items-start p-3">
            <RadioGroupItem
              ref={choice.value === first ? firstRef : undefined}
              value={choice.value}
              id={`${id}-${choice.value}`}
              aria-label={choice.label}
              aria-describedby={
                isOpen ? undefined : `${id}-${choice.value}-closed`
              }
              disabled={!isOpen}
              className="mt-0.5"
            />
            <span className="flex min-w-0 flex-col gap-0.5 text-sm">
              <span className="font-medium">{choice.label}</span>
              {!isOpen && (
                <span id={`${id}-${choice.value}-closed`}>
                  Not available yet
                </span>
              )}
            </span>
          </label>
        )
      })}
    </RadioGroup>
  )
}

function answersOf({
  output,
  researchFirst,
}: Pick<Values, "output" | "researchFirst">): RouteAnswers | undefined {
  const chosen = projectOutputs.find((each) => each === output)

  if (!chosen || (chosen !== "research" && researchFirst === "")) {
    return undefined
  }

  return {
    output: chosen,
    researchFirst: chosen === "research" ? null : researchFirst === "yes",
  }
}

// The project form: a new project in a workspace, a new one linked to another
// project, or the saved form, which only the leader changes. The server checks
// everything again.
export function ProjectForm({
  startsAs,
  rules,
  departments,
  associations,
  target,
  keepsRoute = false,
  children,
}: {
  startsAs: Values
  rules: Omit<ProjectRules, "open">
  departments: string[]
  associations: string[]
  target:
    | { workspaceId: string }
    | { create: (values: Values) => Promise<SaveResult> }
    // `revision` is the form's as it was read.
    | { projectId: string; code: string; revision: number }
  // The route is text: a linked project's follows from the result it started from.
  keepsRoute?: boolean
  // One more section, before the button.
  children?: ReactNode
}) {
  const router = useRouter()
  const [message, setMessage] = useState<string>()
  const [opening, setOpening] = useState(false)

  const [asking, setAsking] = useState<{
    values: Values
    track: ServiceTrack
  }>()

  // Not the page's newest: someone else's change must be seen before it is
  // saved over. It goes up with each of our own.
  const [revision, setRevision] = useState(
    "revision" in target ? target.revision : 0
  )

  const { control, formState, handleSubmit, setError, setValue } =
    useForm<Values>({
      resolver: zodResolver(projectFields(rules), undefined, { raw: true }),
      defaultValues: startsAs,
    })

  const busy = formState.isSubmitting || opening

  const [output, researchFirst, teamKind] = useWatch({
    control,
    name: ["output", "researchFirst", "teamKind"],
  })

  const chosenOutput = projectOutputs.find((each) => each === output)
  const answers = answersOf({ output, researchFirst })

  async function save(values: Values, newRoute?: ServiceTrack) {
    setMessage(undefined)

    // A lost connection throws.
    const result = await (
      "projectId" in target
        ? changeFormAction(target.projectId, revision, values, newRoute)
        : "create" in target
          ? target.create(values)
          : createProjectAction(target.workspaceId, values)
    ).catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    if (result.status === "saved" && result.path) {
      setOpening(true)
      // Never with a refresh: it stops the navigation (lib/run-change.ts).
      router.replace(result.path)

      return
    }

    if (result.status === "saved") {
      setRevision(revision + 1)
      setMessage("✓ Saved")

      return
    }

    setMessage(result.message)

    for (const field of projectFormFields) {
      const wrong = result.errors[field]?.[0]

      if (wrong) {
        setError(field, { message: wrong })
      }
    }
  }

  const submit = handleSubmit(
    async (values) => {
      const next = answersOf(values)
      const track = next && trackOf(next)

      // Another route clears the calendar, so it asks first.
      if (rules.saved && track && track !== rules.saved.track) {
        setMessage(undefined)
        setAsking({ values, track })

        return
      }

      await save(values)
    },
    () => setMessage(undefined)
  )

  const lists = {
    university_course: { label: questions.department, names: departments },
    student_association: { label: questions.association, names: associations },
  }

  const list =
    teamKind === "university_course" || teamKind === "student_association"
      ? lists[teamKind]
      : undefined

  const isNew = !("projectId" in target)

  return (
    <form
      noValidate
      className="relative flex flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <FormSection title={sectionTitles.identity}>
        {"code" in target && (
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{questions.code}</span>
            <span className="fixed-cell w-fit tabular-nums">{target.code}</span>
          </div>
        )}
        <Question name="title" label={questions.title} control={control}>
          {(field, { id, invalid, describedBy }) => (
            <Input
              {...field}
              id={id}
              onChange={(event) => field.onChange(event.target.value)}
              autoComplete="off"
              aria-invalid={invalid}
              aria-required
              aria-describedby={describedBy}
              className={`h-12 ${fieldClass}`}
            />
          )}
        </Question>
        <Question
          name="problemStatement"
          label={questions.problemStatement}
          control={control}
        >
          {(field, { id, invalid, describedBy }) => (
            <Textarea
              {...field}
              id={id}
              onChange={(event) => field.onChange(event.target.value)}
              aria-invalid={invalid}
              aria-required
              aria-describedby={describedBy}
              className={`min-h-28 ${fieldClass}`}
            />
          )}
        </Question>
        <Question
          name="academicLevel"
          label={questions.academicLevel}
          control={control}
        >
          {(field, { id, invalid, describedBy }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger
                ref={field.ref}
                id={id}
                onBlur={field.onBlur}
                aria-invalid={invalid}
                aria-required
                aria-describedby={describedBy}
              >
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                {academicLevels.map((level) => (
                  <SelectItem key={level} value={level}>
                    {academicLevelNames[level]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Question>
        <div className="grid gap-5 sm:grid-cols-2">
          <Question
            name="defenceDate"
            label={questions.defenceDate}
            control={control}
          >
            {(field, { id, invalid, describedBy }) => (
              <DatePicker
                id={id}
                value={field.value}
                onChange={field.onChange}
                invalid={invalid}
                describedBy={describedBy}
                required
              />
            )}
          </Question>
          <Question
            name="durationWeeks"
            label={questions.durationWeeks}
            control={control}
          >
            {(field, { id, invalid, describedBy }) => (
              <Input
                {...field}
                id={id}
                onChange={(event) => field.onChange(event.target.value)}
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={invalid}
                aria-required
                aria-describedby={describedBy}
                className={`h-12 ${fieldClass}`}
              />
            )}
          </Question>
        </div>
      </FormSection>
      <FormSection title={sectionTitles.route}>
        {keepsRoute && answers ? (
          <RouteAnswer answers={answers} />
        ) : (
          <>
            <Question
              name="output"
              label={questions.output}
              control={control}
              isGroup
            >
              {(field, shown) => (
                <Tiles
                  label={questions.output}
                  value={field.value}
                  choices={projectOutputs.map((each) => ({
                    value: each,
                    label: outputNames[each],
                    isOpen: isOutputOpen(each, rules),
                  }))}
                  shown={shown}
                  firstRef={field.ref}
                  onChange={(next) => {
                    field.onChange(next)

                    // Research itself is not asked it.
                    if (next === "research") {
                      setValue("researchFirst", "")
                    }
                  }}
                />
              )}
            </Question>
            {output !== "research" && (
              <Question
                name="researchFirst"
                label={questions.researchFirst}
                control={control}
                isGroup
              >
                {(field, shown) => (
                  <Tiles
                    label={questions.researchFirst}
                    value={field.value}
                    choices={yesNo.map((each) => ({
                      value: each,
                      label: yesNoNames[each],
                      isOpen: isResearchFirstOpen(each, chosenOutput, rules),
                    }))}
                    shown={shown}
                    firstRef={field.ref}
                    onChange={field.onChange}
                  />
                )}
              </Question>
            )}
            {answers && <RouteSummary answers={answers} />}
          </>
        )}
      </FormSection>
      <FormSection title={sectionTitles.team}>
        <Question
          name="teamKind"
          label={questions.teamKind}
          control={control}
          isGroup
        >
          {(field, shown) => (
            <Tiles
              label={questions.teamKind}
              value={field.value}
              choices={teamKinds.map((each) => ({
                value: each,
                label: teamKindNames[each],
              }))}
              shown={shown}
              firstRef={field.ref}
              onChange={(next) => {
                field.onChange(next)
                // A department is no association. Back on the kind it started
                // with, its name comes back.
                setValue(
                  "group",
                  next === (startsAs.teamKind || "university_course")
                    ? startsAs.group
                    : ""
                )
              }}
            />
          )}
        </Question>
        {list && (
          <Question name="group" label={list.label} control={control}>
            {(field, { id, invalid, describedBy }) => (
              <SearchSelect
                {...field}
                key={list.label}
                id={id}
                options={list.names.map((name) => ({
                  value: name,
                  label: name,
                }))}
                searchLabel="Search or type a name"
                maxLength={GROUP_NAME_LENGTH}
                invalid={invalid}
                required
                describedBy={describedBy}
              />
            )}
          </Question>
        )}
      </FormSection>
      {children}
      <div className="tile flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className="text-sm">
          {message}
        </p>
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full shrink-0 px-8 text-base sm:w-fit"
          disabled={busy}
        >
          {isNew
            ? busy
              ? "Creating project…"
              : "Create project"
            : busy
              ? "Saving…"
              : "Save changes"}
        </Button>
      </div>
      <AlertDialog
        open={asking !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setAsking(undefined)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Change the route to {asking && routes[asking.track].name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The calendar is cleared. Your supervisor agrees a new one.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (asking) {
                  void handleSubmit(() => save(asking.values, asking.track))()
                }
              }}
            >
              Change route
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  )
}
