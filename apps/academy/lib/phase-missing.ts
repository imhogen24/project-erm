import type { ToolState } from "@imhogen/engine/projects/projects"

import type { Workbook } from "@/db/workbook-list"
import { failedTestMessages } from "@/lib/failed-tests"
import { THESIS_PAGE } from "@/lib/gate"
import type { ReviewMinutesCheck } from "@/lib/minutes/review-minutes"
import type { Hold } from "@/lib/phase-changes"
import {
  CHANGE_REQUEST_ID,
  CHECKS_ID,
  checkRowId,
  FAILED_TESTS_ID,
  MARKS_ID,
  RELEASE_LIST_ID,
  REVIEW_MINUTES_ID,
  SCREENS_ID,
  SIGN_OFF_ID,
} from "@/lib/phase-page"
import {
  closingFeePath,
  minutesPath,
  missingAnswerPath,
  phasePath,
  teamPath,
  thesisPath,
} from "@/lib/project-paths"
import { toolTitle } from "@/lib/tool-id"

// Why a button of a phase is off, as the page says it beside the button: a few words, and
// where it is put right. It works nothing out anew: every reason is a point the server
// asks for again when the button is pressed (server/phases/submit-phase.ts).

export type Missing = {
  what: string
  detail?: string
  // Of screens nobody began, which say so in place of a detail.
  isNotStarted?: boolean
  href: string
}

// An answer that is missing on a screen: where it stands there (answerPlace) and what it is
// called, such as "Master design specification, DS-004, Unit".
export type FirstMissing = { place: string; name: string }

type Screen = {
  toolId: string
  name: string
  state: ToolState
  wrong: number
  first?: FirstMissing
}

type Row = {
  key: string
  role: string
  names: readonly string[]
  decision: string
  isChanged: boolean
  isVacant: boolean
  problem?: string
}

type OfPhase = { projectId: string; workbook: Workbook }

export type PhaseWorkShown = {
  holds: readonly Hold[]
  screens: readonly Screen[]
  noScreens?: string
  checks: readonly { id: string; check: string; problem?: string }[]
  releases: readonly { id: string; deliverable: string; isChecked: boolean }[]
  signOffs: readonly Row[]
}

const SUPERVISOR = "SUP"

const isIncomplete = ({ state, wrong }: Screen) =>
  state === "notStarted" || wrong > 0

// "1 answer missing: Design brief, Unit", with the name of the first one.
function missingIn({ wrong, first }: Screen) {
  const count = `${wrong} ${wrong === 1 ? "answer" : "answers"} missing`

  if (!first) {
    return count
  }

  return wrong === 1
    ? `${count}: ${first.name}`
    : `${count}, the first is ${first.name}`
}

const counted = (count: number, one: string, more: string) =>
  `${count} ${count === 1 ? one : more}`

// The sentences under "What holds the phase back", each with the page it is settled on.
export const holdsOf = (
  { projectId, workbook }: OfPhase,
  holds: readonly Hold[]
): Missing[] =>
  holds.map(({ why, at }) => {
    if (at.on === "closingFee") {
      return { what: why, href: closingFeePath(projectId) }
    }

    const page =
      at.workbook === workbook ? "" : phasePath(projectId, at.workbook)

    const part =
      at.on === "marks"
        ? `#${MARKS_ID}`
        : at.on === "request"
          ? `#${CHANGE_REQUEST_ID}`
          : ""

    return { what: why, href: `${page}${part}` }
  })

// The first screen with something missing by its name, as that is where a team goes on, led
// to at its first missing answer, and how many more there are.
function screensOf(
  { projectId }: OfPhase,
  { screens, noScreens }: Pick<PhaseWorkShown, "screens" | "noScreens">
): Missing[] {
  if (noScreens) {
    return [{ what: noScreens, href: `#${SCREENS_ID}` }]
  }

  const [first, ...more] = screens.filter(isIncomplete)

  if (!first) {
    return []
  }

  const unstarted = more.filter(({ state }) => state === "notStarted").length
  const wrong = more.reduce((all, screen) => all + screen.wrong, 0)
  const isThesis = first.toolId === THESIS_PAGE

  return [
    {
      what: isThesis ? first.name : toolTitle(first),
      ...(first.state === "notStarted"
        ? { isNotStarted: true }
        : { detail: missingIn(first) }),
      href: isThesis
        ? thesisPath(projectId)
        : missingAnswerPath(projectId, first.toolId, first.first?.place),
    },
    ...(more.length === 0
      ? []
      : [
          {
            what: counted(more.length, "more screen", "more screens"),
            ...(unstarted === more.length
              ? { isNotStarted: true }
              : {
                  detail: [
                    ...(unstarted > 0 ? [`${unstarted} not started`] : []),
                    `${counted(wrong, "answer", "answers")} missing`,
                  ].join(", "),
                }),
            href: `#${SCREENS_ID}`,
          },
        ]),
  ]
}

export function failedChecksOf(
  checks: PhaseWorkShown["checks"]
): Missing | undefined {
  const failed = checks.filter(({ problem }) => problem !== undefined)
  const [first] = failed

  return (
    first && {
      what: counted(failed.length, "check fails", "checks fail"),
      detail:
        failed.length === 1
          ? `${first.id} ${first.check}`
          : failed.map(({ id }) => id).join(", "),
      href: `#${checkRowId(first.id)}`,
    }
  )
}

function releasesOf(releases: PhaseWorkShown["releases"]): Missing[] {
  const open = releases.filter(({ isChecked }) => !isChecked)

  return open.length === 0
    ? []
    : [
        {
          what: counted(
            open.length,
            "document is not ticked",
            "documents are not ticked"
          ),
          detail: open.map(({ id }) => id).join(", "),
          href: `#${RELEASE_LIST_ID}`,
        },
      ]
}

const rolesOf = (rows: readonly Row[]) =>
  rows.map(({ role }) => role).join(", ")

function signaturesOf({ projectId }: OfPhase, rows: readonly Row[]): Missing[] {
  const students = rows.filter(({ key }) => key !== SUPERVISOR)
  const signing = students.filter(({ decision }) => decision !== "Approved")
  const vacant = students.filter(({ isVacant }) => isVacant)
  const changed = signing.filter(({ isChanged }) => isChanged)

  const unsigned = signing.filter(
    (row) => !vacant.includes(row) && !changed.includes(row)
  )

  const noSupervisor = rows.find(({ key }) => key === SUPERVISOR)?.problem

  return [
    ...vacant.map(({ role }) => ({
      what: `Nobody is ${role}`,
      detail: "The project lead can give someone the role",
      href: teamPath(projectId),
    })),
    ...(changed.length === 0
      ? []
      : [
          {
            what: counted(
              changed.length,
              "signature no longer counts, as the work changed",
              "signatures no longer count, as the work changed"
            ),
            detail: rolesOf(changed),
            href: `#${SIGN_OFF_ID}`,
          },
        ]),
    ...(unsigned.length === 0
      ? []
      : [
          {
            what: counted(
              unsigned.length,
              "signature is missing",
              "signatures are missing"
            ),
            detail: rolesOf(unsigned),
            href: `#${SIGN_OFF_ID}`,
          },
        ]),
    ...(noSupervisor
      ? [{ what: noSupervisor, href: teamPath(projectId) }]
      : []),
  ]
}

// What keeps Submit for review off, in the order somebody would put it right: nothing once
// it may be pressed.
export const missingToSubmit = (
  of: OfPhase,
  work: PhaseWorkShown
): Missing[] => [
  ...holdsOf(of, work.holds),
  ...screensOf(of, work),
  ...[failedChecksOf(work.checks)].flatMap((each) => each ?? []),
  ...releasesOf(work.releases),
  ...signaturesOf(of, work.signOffs),
]

// Where each reason of whyNoPass is put right.
const placeOfRefusal = (refusal: string) =>
  refusal.startsWith("Explain ") || refusal.includes(" is a safety test")
    ? FAILED_TESTS_ID
    : CHECKS_ID

// What keeps Submit for a thesis-only pass off: the reason whyNoPass gives, and what holds
// back the other button too. Its checks may fail.
export const missingToPass = (
  of: OfPhase,
  { refusal, ...work }: PhaseWorkShown & { refusal?: string }
): Missing[] => [
  ...holdsOf(of, work.holds),
  ...(refusal && refusal !== failedTestMessages.notReady
    ? [{ what: refusal, href: `#${placeOfRefusal(refusal)}` }]
    : []),
  ...screensOf(of, work),
  ...releasesOf(work.releases),
  ...signaturesOf(of, work.signOffs),
]

// What keeps Approve and Open thesis only off. It never holds back the team.
export function missingToApprove(
  { projectId }: OfPhase,
  reviewMinutes: ReviewMinutesCheck | undefined
): Missing[] {
  if (!reviewMinutes || reviewMinutes.isReady) {
    return []
  }

  const { found, problems } = reviewMinutes

  return [
    {
      what: found
        ? "The review minutes are not ready"
        : "The review minutes are missing",
      detail: problems.join(" ") || undefined,
      href: found ? minutesPath(projectId, found.id) : `#${REVIEW_MINUTES_ID}`,
    },
  ]
}
