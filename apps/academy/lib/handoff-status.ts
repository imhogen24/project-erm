import type { JsonObject } from "@imhogen/engine/db/schema"

import { textOf } from "@/lib/cell-values"
import {
  AFTER_APPROVAL,
  BLOCKED,
  FINISHED,
  LATER_WORK,
  NO_PROJECT,
  READY,
  STARTED,
} from "@/workbooks/04H/vault-tables"

// What became of the handoffs of a research project, as that is today.
// A type and not an interface, so it can go with a screen's answers.
export type HandoffsNow = {
  // The research ended with a result that starts no design.
  isBlocked: boolean
  // The project of each handoff that has one now, by the handoff's ID. Only its ID to
  // read: whoever sees this may not open it.
  projects: Readonly<Record<string, { code: string; isFinished: boolean }>>
}

const NOT_SAID = "-"

// The status of one handoff of P8.3. The first case that fits counts. Nothing is said of
// a row that does not say yet what it becomes, or where nobody asked what became of them,
// as in an earlier version.
export function handoffStatus(
  { id, becomes }: JsonObject,
  now: HandoffsNow | undefined,
  isResearchFinished: boolean
): string {
  if (!textOf(becomes) || !now) {
    return NOT_SAID
  }

  if (becomes === LATER_WORK) {
    return NO_PROJECT
  }

  if (now.isBlocked) {
    return BLOCKED
  }

  if (!isResearchFinished) {
    return AFTER_APPROVAL
  }

  const project = now.projects[String(id)]

  return project
    ? `${project.isFinished ? FINISHED : STARTED}, ${project.code}`
    : READY
}
