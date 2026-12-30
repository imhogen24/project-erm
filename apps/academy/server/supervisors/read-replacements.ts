import type { ActionContext } from "@imhogen/engine/context"
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  people,
  projectDetails,
  projects,
  supervisorReplacements,
  supervisorRequests,
} from "@/db/schema"
import type {
  ImhogenReason,
  ReplacementReason,
  RequestDecider,
} from "@/db/supervisor-lists"
import type { LastChosen } from "@/lib/replacement-fields"
import { waitedText } from "@/lib/working-days"

import { inboxIn } from "./inbox-in"
import {
  isToChoose,
  mayDecideFor,
  readTeams,
  type SupervisedTeam,
} from "./read-teams"
import { deciderOf, notOnTeam } from "./viewer"

// A supervisor somebody else must be chosen for, on the waiting list.
export type ReplacementSeen = Omit<SupervisedTeam, "status"> & {
  id: string
  // What was asked, or why somebody must be chosen again.
  why:
    | { kind: "asked"; reason: ReplacementReason; details?: string; by: string }
    | LastChosen
  // Only a team's request, while the supervisor is in place.
  mayRefuse: boolean
  waitingSince: Date
  // "3 working days".
  waited: string
  waitsFor: RequestDecider
  imhogenReason: ImhogenReason | null
}

// The replacements that wait for somebody to be chosen, the longest wait first, and
// for staff those that are with IMHOGEN before the others. A contact sees all of
// their groups', also what is with IMHOGEN.
export async function listReplacements(
  ctx: ActionContext,
  now: Date
): Promise<ReplacementSeen[]> {
  const decider = await deciderOf(ctx)

  if (!decider) {
    return []
  }

  const teams = await readTeams(ctx.database, decider, {
    now,
    onlyToChoose: true,
  })

  const askers = await ctx.database
    .select({ id: people.id, name: people.name })
    .from(people)
    .where(
      inArray(
        people.id,
        teams.flatMap(({ replacement }) => replacement?.openedBy ?? [])
      )
    )

  const isLater = ({ waitsFor }: ReplacementSeen) =>
    decider.isStaff && waitsFor !== "imhogen"

  return teams
    .flatMap(({ status, replacement, ...team }): ReplacementSeen[] => {
      // An open one always has both (supervisor_replacements_waits).
      if (!replacement?.waitingSince || !replacement.waitsFor) {
        return []
      }

      const { id, reason, details, askedBy, openedBy } = replacement

      const why: ReplacementSeen["why"] = isToChoose(status)
        ? status
        : {
            kind: "asked",
            reason,
            details: details ?? undefined,
            by: askers.find((each) => each.id === openedBy)?.name ?? "-",
          }

      return [
        {
          ...team,
          // One who did not answer may still accept, but nobody counts on it.
          supervisor: isToChoose(status) ? undefined : team.supervisor,
          id,
          why,
          mayRefuse: why.kind === "asked" && askedBy === "team",
          waitingSince: replacement.waitingSince,
          waited: waitedText(replacement.waitingSince, now),
          waitsFor: replacement.waitsFor,
          imhogenReason: replacement.imhogenReason,
        },
      ]
    })
    .toSorted(
      (one, other) =>
        Number(isLater(one)) - Number(isLater(other)) ||
        +one.waitingSince - +other.waitingSince ||
        one.project.code.localeCompare(other.project.code)
    )
}

// How many of them wait for this person: for staff only those with IMHOGEN.
export async function countReplacements(ctx: ActionContext): Promise<number> {
  const decider = await deciderOf(ctx)

  if (!decider) {
    return 0
  }

  const [found] = await ctx.database
    .select({ waiting: count() })
    .from(supervisorReplacements)
    .innerJoin(projects, eq(projects.id, supervisorReplacements.projectId))
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .leftJoin(
      supervisorRequests,
      and(
        eq(supervisorRequests.projectId, projects.id),
        eq(supervisorRequests.status, "confirmed")
      )
    )
    .where(
      and(
        mayDecideFor(ctx.database, decider),
        eq(supervisorReplacements.status, "choosing"),
        decider.isStaff
          ? eq(supervisorReplacements.waitsFor, "imhogen")
          : undefined
      )
    )

  return found?.waiting ?? 0
}

type Decided = {
  id: string
  project: { name: string; code: string }
  // Whom it was about.
  supervisor: { name: string; email: string; phone: string | null }
  is: "replaced" | "not_replaced"
  result: string
  // Why it was refused.
  reason?: string
  decidedAt: Date
  decidedBy: string
}

// The latest replacements that were decided: somebody was chosen, whether or not
// they answered yet, or the team's request was refused.
export async function decidedReplacements(
  ctx: ActionContext,
  most: number
): Promise<Decided[]> {
  const { database } = ctx
  const decider = await deciderOf(ctx)

  if (!decider) {
    return []
  }

  const old = alias(supervisorRequests, "old_request")
  const chosen = alias(supervisorRequests, "chosen_request")
  const by = alias(people, "decider")

  const isChosen = inArray(supervisorReplacements.status, ["invited", "done"])

  // Each kind is read by its own day, so the latest of both are among them.
  const read = (isRefused: boolean) =>
    database
      .select({
        id: supervisorReplacements.id,
        project: { name: projects.name, code: projects.requestId },
        old,
        chosen: chosen.supervisorName,
        refusal: supervisorReplacements.refusalReason,
        chosenAt: chosen.decidedAt,
        endedAt: supervisorReplacements.endedAt,
        by: by.name,
      })
      .from(supervisorReplacements)
      .innerJoin(projects, eq(projects.id, supervisorReplacements.projectId))
      .innerJoin(old, eq(old.id, supervisorReplacements.oldRequestId))
      .leftJoin(chosen, eq(chosen.id, supervisorReplacements.newRequestId))
      .innerJoin(
        by,
        eq(by.id, isRefused ? supervisorReplacements.endedBy : chosen.decidedBy)
      )
      .where(
        and(
          isRefused ? eq(supervisorReplacements.ending, "refused") : isChosen,
          isNotNull(
            isRefused ? supervisorReplacements.endedAt : chosen.decidedAt
          ),
          notOnTeam(database, projects.id, decider),
          ne(inboxIn(old.supervisorEmail), decider.inbox),
          or(
            isNull(chosen.id),
            ne(inboxIn(chosen.supervisorEmail), decider.inbox)
          ),
          decider.isStaff ? undefined : inArray(old.groupId, decider.groupIds)
        )
      )
      .orderBy(
        desc(isRefused ? supervisorReplacements.endedAt : chosen.decidedAt),
        desc(supervisorReplacements.id)
      )
      .limit(most)

  const rows = [...(await read(true)), ...(await read(false))]

  return rows.map(({ id, project, old: request, ...row }) => ({
    id,
    project,
    supervisor: {
      name: request.supervisorName,
      email: request.supervisorEmail,
      phone: request.supervisorPhone,
    },
    is: row.refusal ? "not_replaced" : "replaced",
    result: row.refusal ? "Not replaced" : `Replaced by ${row.chosen}`,
    reason: row.refusal ?? undefined,
    // The query left out a row without its day.
    decidedAt: (row.refusal ? row.endedAt : row.chosenAt)!,
    decidedBy: row.by,
  }))
}
