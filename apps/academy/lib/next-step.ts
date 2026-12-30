import type { TeamKind } from "@/db/supervisor-lists"
import type { InboxKind } from "@/lib/inbox"
import type { ShownPhaseState } from "@/lib/phase-state"
import {
  calendarPath,
  formPath,
  phasePath,
  teamPath,
} from "@/lib/project-paths"
import {
  phaseOfRoute,
  phaseTitle,
  type ServiceTrack,
} from "@/lib/project-routes"
import type { OpenedState } from "@/lib/road-progress"
import { supervisorForWhom } from "@/lib/team-overview"
import type { ProjectSetup, SetupPart } from "@/server/projects/project-setup"

// Who can do a step, as the server allows it: the Project Lead alone, any student of the
// team, the supervisor, or somebody who does it on another page than the project's.
export type Actor = "leader" | "students" | "supervisor" | "other"

// Who reads the page. The Project Lead is a student too.
export type StepReader = Record<
  "isLeader" | "isStudent" | "isSupervisor",
  boolean
>

export const canAct = (
  actor: Actor,
  { isLeader, isStudent, isSupervisor }: StepReader
): boolean =>
  ({
    leader: isLeader,
    students: isStudent,
    supervisor: isSupervisor,
    other: false,
  })[actor]

// What a project waits on now: a part of its set-up or the phase that opened last, who must
// act, and the page where it is done.
export type ProjectStep = {
  title: string
  href: string
  // "Waits for the Project Lead to propose it".
  says: string
  actor: Actor
  // Where the phase stands. A part of the set-up has none.
  state?: ShownPhaseState
}

export type NamedPart = { name: string; href: string; part: SetupPart }

export const setupParts = (
  projectId: string,
  { form, team, supervisor, calendar }: ProjectSetup
): NamedPart[] => [
  { name: "Project form", href: formPath(projectId), part: form },
  { name: "Team", href: teamPath(projectId), part: team },
  { name: "Supervisor", href: teamPath(projectId), part: supervisor },
  { name: "Calendar", href: calendarPath(projectId), part: calendar },
]

export type Wait = { says: string; actor: Actor }

const wait = (actor: Actor, who: string, does: string): Wait => ({
  says: `Waits for ${who} to ${does}`,
  actor,
})

const leader = (does: string) => wait("leader", "the Project Lead", does)

const team = (does: string) => wait("students", "the team", does)

// Whom a request for a supervisor waits for, in the words of the page Team.
function confirmerOf({ waitsFor }: SetupPart, teamKind: TeamKind): string {
  const who = supervisorForWhom(waitsFor ?? null, teamKind)

  return who === "IMHOGEN" ? who : `the ${who}`
}

// Who must act on a part of the set-up, by what is missing (project-setup.ts).
export function waitOfPart(
  part: SetupPart,
  { supervisor, teamKind }: { supervisor: string; teamKind: TeamKind }
): Wait {
  const { missing = "" } = part

  switch (missing) {
    case "Not complete":
      return leader("complete it")
    case "No student yet":
      return wait("other", "a student", "join")
    case "No supervisor yet":
      return leader("name a supervisor")
    case "Not confirmed":
      return leader("name another supervisor")
    case "Waiting to be confirmed":
      return wait(
        "other",
        confirmerOf(part, teamKind),
        "confirm the supervisor"
      )
    case "Has not accepted yet":
      return wait("other", "the supervisor", "accept")
    case "Not proposed yet":
      return leader("propose it")
    case "Sent back":
      return leader("propose it again")
    case "Waiting for the supervisor":
      return wait("supervisor", supervisor, "agree")
    default:
      return { says: missing, actor: "other" }
  }
}

// Who must act on a phase, by its state. Nobody on one that is approved, skipped or shut.
export const waitOfPhase = (
  state: ShownPhaseState,
  supervisor: string
): Wait | undefined => {
  switch (state) {
    case "open":
      return team("submit it for review")
    case "open_for_change":
      return team("submit the change for review")
    case "sent_back":
      return team("submit it again")
    case "in_review":
      return wait("supervisor", supervisor, "approve it or send it back")
    default:
      return undefined
  }
}

// Nothing for a project that is finished or closed: the page does not ask for one.
export function projectStep({
  projectId,
  isSettingUp,
  track,
  parts,
  opened,
  supervisor = "the supervisor",
  teamKind,
}: {
  projectId: string
  isSettingUp: boolean
  track: ServiceTrack
  parts: readonly NamedPart[]
  // The oldest first, as phaseStatesOf returns them.
  opened: readonly OpenedState[]
  supervisor?: string
  teamKind: TeamKind
}): ProjectStep | undefined {
  const first = parts.find(({ part }) => !part.isDone)

  if (isSettingUp && first) {
    return {
      title: first.name,
      href: first.href,
      ...waitOfPart(first.part, { supervisor, teamKind }),
    }
  }

  const newest = opened.findLast(({ state }) => state !== "skipped")
  const phase = newest && phaseOfRoute(track, newest.workbook)
  const waits = newest && waitOfPhase(newest.state, supervisor)

  return (
    phase &&
    waits && {
      title: phaseTitle(phase),
      href: phasePath(projectId, phase.workbook),
      state: newest.state,
      ...waits,
    }
  )
}

// What the button of a row says, by what opens.
export const openNames = {
  sent_back: "Open phase",
  open_for_change: "Open phase",
  mark: "Open phase",
  phase: "Review phase",
  change_request: "Open phase",
  checked_mark: "Open phase",
  thesis: "Open thesis",
  test_plan: "Open test plan",
  minutes: "Open minutes",
  mention: "Open comment",
  task: "Open minutes",
} as const satisfies Record<InboxKind, string>
