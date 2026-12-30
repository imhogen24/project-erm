import { shownDay } from "@imhogen/engine/fields/shown-day"
import { tidy } from "@imhogen/ui/lib/search-options"
import { z } from "zod"

import {
  academicLevels,
  projectOutputs,
  type AcademicLevel,
  type ProjectOutput,
} from "@/db/project-lists"
import { teamKinds, type TeamKind } from "@/db/supervisor-lists"
import { requiredText } from "@/lib/account-details"
import { openTracks, trackOf, type ServiceTrack } from "@/lib/project-routes"

export { academicLevels, projectOutputs, teamKinds }

export type { AcademicLevel, ProjectOutput, TeamKind }

export const TITLE_LENGTH = 150

export const GROUP_NAME_LENGTH = 120

const PROBLEM_MIN = 30

export const PROBLEM_LENGTH = 2000

const WEEKS = { min: 8, max: 32 }

const REASON_LENGTH = 500

export const academicLevelNames = {
  final_year_capstone: "Final-Year Capstone",
  course_mini_project: "Course Mini-Project",
  student_competition: "Student Competition",
} as const satisfies Record<AcademicLevel, string>

export const outputNames = {
  machine: "Physical machine, device, component, or prototype",
  existing_process: "Existing workshop or factory process optimization",
  new_line: "New processing line or plant design",
  research: "Open scientific question or feasibility study first",
} as const satisfies Record<ProjectOutput, string>

export const yesNo = ["yes", "no"] as const

export const yesNoNames = { yes: "Yes", no: "No" } as const

export const ROUTE_CLOSED = "Choose one of the routes shown."

export const NO_GROUP = "Choose the department or association of this team."

export const DATE_AFTER_TODAY = "Pick a date after today."

const PROBLEM_TOO_SHORT = `Describe the problem in at least ${PROBLEM_MIN} characters.`

const WRONG_WEEKS = `Enter ${WEEKS.min} to ${WEEKS.max} weeks.`

const isDay = (text: string) => z.iso.date().safeParse(text).success

export const dayField = z.string().refine(isDay)

// The form as it is typed. An empty text is nothing yet.
const typed = z.object({
  title: z.string(),
  problemStatement: z.string(),
  academicLevel: z.string(),
  defenceDate: z.string(),
  durationWeeks: z.string(),
  output: z.string(),
  researchFirst: z.string(),
  teamKind: z.string(),
  // The department's or association's name, listed or typed.
  group: z.string(),
})

export type ProjectForm = z.input<typeof typed>

export const projectFormFields = typed.keyof().options

export type ProjectAnswers = {
  title: string
  problemStatement: string
  academicLevel: AcademicLevel
  defenceDate: string
  durationWeeks: number
  output: ProjectOutput
  researchFirst: boolean | null
  teamKind: TeamKind
  group: string | null
}

export type ProjectRules = {
  today: string
  // The routes that may be picked now.
  open?: readonly ServiceTrack[]
  // What is saved already: the project keeps its own route even while that is
  // closed, and a defence date that has passed.
  saved?: {
    track: ServiceTrack
    defenceDate: string
    // The start date of its calendar, when it has one.
    calendarStart?: string
  }
}

const fieldsOf = {
  title: requiredText("Give the project a title.", TITLE_LENGTH),
  problemStatement: z
    .string()
    .trim()
    .min(PROBLEM_MIN, PROBLEM_TOO_SHORT)
    .max(PROBLEM_LENGTH, `Use at most ${PROBLEM_LENGTH} characters.`),
  academicLevel: z
    .string()
    .pipe(z.enum(academicLevels, "Choose the academic level.")),
  durationWeeks: z
    .string()
    .trim()
    .regex(/^\d+$/, WRONG_WEEKS)
    .transform(Number)
    .pipe(z.number().min(WEEKS.min, WRONG_WEEKS).max(WEEKS.max, WRONG_WEEKS)),
  output: z
    .string()
    .pipe(z.enum(projectOutputs, "Choose what your project makes.")),
  researchFirst: z.string().pipe(z.enum(yesNo, "Choose Yes or No.")),
  teamKind: z.string().pipe(z.enum(teamKinds, "Choose the kind of team.")),
  group: z
    .string()
    .transform(tidy)
    .pipe(requiredText(NO_GROUP, GROUP_NAME_LENGTH)),
}

// The project form, checked in the browser and again on the server. Every
// answer is checked at once, so an empty form names all that are missing.
export function projectFields({
  today,
  open = openTracks,
  saved,
}: ProjectRules) {
  return typed.transform((form, context): ProjectAnswers => {
    const refuse = (field: keyof ProjectForm, message: string) =>
      context.addIssue({ code: "custom", path: [field], message })

    // The answer, or nothing once its message is given.
    function read<Field extends keyof typeof fieldsOf>(
      field: Field
    ): z.output<(typeof fieldsOf)[Field]> | undefined {
      const parsed = fieldsOf[field].safeParse(form[field])

      if (!parsed.success) {
        refuse(field, parsed.error.issues[0]!.message)

        return undefined
      }

      // SAFETY: parsed came from fieldsOf[field], whose output this is;
      // TypeScript cannot follow a generic key into the object.
      return parsed.data as z.output<(typeof fieldsOf)[Field]>
    }

    const title = read("title")
    const problemStatement = read("problemStatement")
    const academicLevel = read("academicLevel")
    const durationWeeks = read("durationWeeks")
    const output = read("output")

    const answeredFirst =
      form.output === "research" ? undefined : read("researchFirst")

    const teamKind = read("teamKind")

    const group =
      teamKind === undefined || teamKind === "independent"
        ? null
        : read("group")

    const researchFirst = answeredFirst ? answeredFirst === "yes" : null

    const track =
      output && (output === "research" || answeredFirst)
        ? trackOf({ output, researchFirst })
        : undefined

    if (track && track !== saved?.track && !open.includes(track)) {
      refuse(researchFirst ? "researchFirst" : "output", ROUTE_CLOSED)
    }

    const { defenceDate } = form

    // Another route clears the calendar, and its start date with it.
    const calendarStart =
      track === saved?.track ? saved?.calendarStart : undefined

    if (
      !isDay(defenceDate) ||
      (defenceDate !== saved?.defenceDate && defenceDate <= today)
    ) {
      refuse("defenceDate", DATE_AFTER_TODAY)
    } else if (calendarStart && defenceDate <= calendarStart) {
      refuse(
        "defenceDate",
        `The defence must be after the start date, ${shownDay(calendarStart)}.`
      )
    }

    if (
      title === undefined ||
      problemStatement === undefined ||
      academicLevel === undefined ||
      durationWeeks === undefined ||
      output === undefined ||
      teamKind === undefined ||
      group === undefined
    ) {
      return z.NEVER
    }

    return {
      title,
      problemStatement,
      academicLevel,
      defenceDate,
      durationWeeks,
      output,
      researchFirst,
      teamKind,
      group,
    }
  })
}

export const emptyProjectForm: ProjectForm = {
  title: "",
  problemStatement: "",
  academicLevel: "",
  defenceDate: "",
  durationWeeks: "",
  output: "",
  researchFirst: "",
  teamKind: "",
  group: "",
}

const mayTake = (track: ServiceTrack, { open = openTracks, saved }: Picks) =>
  track === saved?.track || open.includes(track)

type Picks = Pick<ProjectRules, "open" | "saved">

// Whether an answer to "What is the primary engineering output" can be picked:
// one of the routes it leads to is open, or is the project's own.
export function isOutputOpen(output: ProjectOutput, picks: Picks): boolean {
  return (
    mayTake(trackOf({ output, researchFirst: false }), picks) ||
    mayTake(trackOf({ output, researchFirst: true }), picks)
  )
}

// The same for the answers to research first, once the output is known.
export function isResearchFirstOpen(
  answer: (typeof yesNo)[number],
  output: ProjectOutput | undefined,
  picks: Picks
): boolean {
  return answer === "yes"
    ? mayTake("AC-RD", picks)
    : output === undefined ||
        mayTake(trackOf({ output, researchFirst: false }), picks)
}

// The answers the form offers: one that leads only to a closed route is left out, unless the
// project already has it.
export const outputChoices = (picks: Picks) =>
  projectOutputs.flatMap((value) =>
    isOutputOpen(value, picks) ? [{ value, label: outputNames[value] }] : []
  )

export const researchFirstChoices = (
  output: ProjectOutput | undefined,
  picks: Picks
) =>
  yesNo.flatMap((value) =>
    isResearchFirstOpen(value, output, picks)
      ? [{ value, label: yesNoNames[value] }]
      : []
  )

const REASON_MISSING = "Say why the project closes."

export const closeFields = z.object({
  reason: requiredText(REASON_MISSING, REASON_LENGTH),
})

export type CloseFields = z.input<typeof closeFields>

export const sendBackFields = z.object({
  reason: requiredText("Say what needs changing.", REASON_LENGTH),
})

export type SendBackFields = z.input<typeof sendBackFields>

// The calendar as it is typed: the start date and each phase's target date, by
// the phase's number. An empty text is nothing yet.
export const calendarForm = z.object({
  startDate: z.union([z.literal(""), dayField]),
  dates: z.record(
    z.string().regex(/^[1-8]$/),
    z.union([z.literal(""), dayField])
  ),
})

export type CalendarForm = z.input<typeof calendarForm>
