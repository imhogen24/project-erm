import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq } from "drizzle-orm"

import {
  supervisorReplacements,
  supervisorRequests,
  type SupervisorReplacement,
} from "@/db/schema"
import type {
  ReplacementAsker,
  ReplacementReason,
  RequestDecider,
} from "@/db/supervisor-lists"
import { silenceText, type Suggestion } from "@/lib/replacement-fields"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"
import {
  isStudentRole,
  personOf,
  supervisorOn,
} from "@/server/projects/project-people"
import type { OpenedProject } from "@/server/projects/with-project"

import { silenceFor } from "./phase-waits"
import { isRequest, requestShownFor } from "./replacements"
import { confirmedRequestOf } from "./request-rows"

// What a project's own people see of a replacement on the Team page. Everything is
// left out for an observer or a mentor. The supervisor sees that the team asked and
// the reason it picked, never what it wrote or whom it suggested.
export type TeamReplacement = {
  // A request that waits, while the supervisor is in place.
  asked?: {
    id: string
    by: ReplacementAsker
    reason: ReplacementReason
    askedBy: string
    askedAt: Date
    waitsFor: RequestDecider
    // What the team wrote.
    details?: string
    suggested?: Suggestion
    mayWithdraw: boolean
  }
  // Somebody must be chosen: the last one declined or cannot supervise.
  choosing?: {
    kind: "declined" | "refused"
    name: string
    waitsFor: RequestDecider
    suggested?: Suggestion
  }
  // The team's last request was refused, and the supervisor is still the same.
  refused?: { reason: string; at: Date }
  maySuggest: boolean
  // What asking needs, for whoever may.
  mayAsk?: {
    isSilent: boolean
    // Why "Does not answer" cannot be picked.
    silence: string
  }
  mayStop: boolean
}

const suggestedIn = ({
  suggestedName,
  suggestedEmail,
}: SupervisorReplacement): Suggestion | undefined =>
  suggestedName && suggestedEmail
    ? { name: suggestedName, email: suggestedEmail }
    : undefined

async function requestOf(database: Reader, requestId: string) {
  const [request] = await database
    .select()
    .from(supervisorRequests)
    .where(eq(supervisorRequests.id, requestId))

  return request!
}

// The team's last request about the supervisor who is in place, when it was
// refused.
async function lastRefused(
  database: Reader,
  projectId: string,
  presentId: string
): Promise<TeamReplacement["refused"]> {
  const [last] = await database
    .select()
    .from(supervisorReplacements)
    .where(
      and(
        eq(supervisorReplacements.projectId, projectId),
        eq(supervisorReplacements.oldRequestId, presentId),
        eq(supervisorReplacements.askedBy, "team")
      )
    )
    .orderBy(desc(supervisorReplacements.openedAt))
    .limit(1)

  return last?.refusalReason && last.endedAt
    ? { reason: last.refusalReason, at: last.endedAt }
    : undefined
}

export async function readTeamReplacement(
  database: Reader,
  {
    opened: { project, details, roles },
    open,
    now,
  }: {
    opened: OpenedProject
    open: SupervisorReplacement | undefined
    now: Date
  }
): Promise<TeamReplacement> {
  const isStudent = roles.some(isStudentRole)
  const isSupervisor = roles.includes("SUP")

  if (!isStudent && !isSupervisor) {
    return { maySuggest: false, mayStop: false }
  }

  const present = await confirmedRequestOf(database, project.id)

  const isInPlace =
    project.status === "active" &&
    details.firstReadyAt !== null &&
    present !== undefined &&
    (await supervisorOn(database, project.id)) !== undefined

  const shown: TeamReplacement = {
    maySuggest: isStudent && open?.status === "choosing",
    mayStop: isSupervisor && isInPlace && open?.askedBy !== "supervisor",
  }

  if (!open) {
    if (isStudent && present) {
      shown.refused = await lastRefused(database, project.id, present.id)
    }

    if (isStudent && isInPlace) {
      const longest = await silenceFor(database, project.id, now)

      shown.mayAsk = {
        isSilent:
          longest !== undefined && longest.days >= SILENT_AFTER_WORKING_DAYS,
        silence: silenceText(longest),
      }
    }

    return shown
  }

  const suggested = isStudent ? suggestedIn(open) : undefined
  // An open one always waits for somebody (supervisor_replacements_waits).
  const waitsFor = open.waitsFor!

  if (isRequest(open)) {
    const by = open.askedBy!

    shown.asked = {
      id: open.id,
      by,
      reason: open.reason,
      askedBy: (await personOf(database, open.openedBy)).name,
      askedAt: open.openedAt,
      waitsFor,
      details:
        isStudent && by === "team" ? (open.details ?? undefined) : undefined,
      suggested,
      mayWithdraw: by === "team" ? isStudent : isSupervisor,
    }
  } else if (open.status === "choosing" && isStudent) {
    const last = await requestOf(database, requestShownFor(open))

    shown.choosing = {
      kind: last.status === "refused" ? "refused" : "declined",
      name: last.supervisorName,
      waitsFor,
      suggested,
    }
  }

  return shown
}
