import { writeAudit } from "@imhogen/engine/audit"
import type { JsonValue } from "@imhogen/engine/db/schema"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { and, eq, isNull } from "drizzle-orm"

import type { MarkedChange } from "@/db/project-lists"
import {
  phaseMarks,
  type PhaseChangeRequest,
  type PhaseMark,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { GateUse } from "@/lib/gate"
import { phasesAfter, type Phase } from "@/lib/project-routes"
import type { InProject } from "@/server/projects/with-project"
import { pickedUses } from "@/server/thesis/picked-uses"

import { differingFields, keptAnswers, shownAnswer } from "./changed-fields"
import { recordsOf } from "./phase-work"
import { usesOf } from "./phase-uses"
import { clearAnswered } from "./tell-marks"
import { phasesOf } from "./read-phases"

type By = Pick<InProject, "transaction" | "actor" | "project">

// A line in the audit log for each step of a mark, about the project and no record.
// The database's actions are shared with the ERM and have none for a mark, so each is
// an update.
export function auditMark(
  { transaction, actor, project }: By,
  { id, workbook, answer }: PhaseMark,
  after: Record<string, JsonValue>
): Promise<void> {
  return writeAudit(
    transaction,
    { recordId: null, projectId: project.id, actor, action: "updated" },
    [
      {
        field: `phase_mark.${workbook}`,
        oldValue: { id, answer },
        newValue: { id, ...after },
      },
    ]
  )
}

// What a phase used of the fields that changed, by the screens it started.
function usedBy(
  workbook: Workbook,
  started: readonly ToolRecord[],
  changed: readonly Omit<MarkedChange, "usedIn">[],
  // What the chapters of the thesis picked, which no definition names.
  picked: readonly GateUse[]
): MarkedChange[] {
  const uses = [...usesOf(workbook), ...picked].filter(({ screen }) =>
    started.some(({ toolId }) => toolId === screen)
  )

  return changed.flatMap((change) => {
    const usedIn = uses.flatMap(({ screen, tool, field }) =>
      tool === change.toolId && field === change.field ? [screen] : []
    )

    return usedIn.length > 0
      ? [{ ...change, usedIn: [...new Set(usedIn)] }]
      : []
  })
}

// Marks each later phase that has opened and used a field which an approved change
// altered, inside the approval that ends the change. It changes no phase and no
// record: each record that used one only gets a line in the audit log. Returns the
// marked phases, in the order of the route.
export async function markLaterPhases(
  { transaction, actor, project }: By,
  {
    id: changeRequestId,
    workbook,
    replacesVersionId,
  }: Pick<PhaseChangeRequest, "id" | "workbook" | "replacesVersionId">,
  now: Date
): Promise<Phase[]> {
  const at = { projectId: project.id, track: project.serviceTrack }
  const records = await recordsOf(transaction, { ...at, workbook })

  // An approved request always holds the version it replaced.
  const before = await keptAnswers(transaction, replacesVersionId!)

  // Locked by the approval, so each record holds its inherited values itself.
  const after = new Map(records.map(({ toolId, payload }) => [toolId, payload]))

  const changed = [...differingFields(before, after)].flatMap(
    ([toolId, fields]) =>
      fields.map((field) => {
        const [was, now] = [before, after].map((answers) =>
          shownAnswer(field, answers.get(toolId)?.[field.key])
        )

        return {
          toolId,
          field: field.key,
          label: field.label,
          ...(was !== undefined &&
            now !== undefined && { values: { was, now } }),
        }
      })
  )

  const opened = await phasesOf(transaction, project.id)
  const marked: Phase[] = []

  for (const phase of phasesAfter(project.serviceTrack, workbook)) {
    if (!opened.some((each) => each.workbook === phase.workbook)) {
      continue
    }

    const started = await recordsOf(transaction, {
      ...at,
      workbook: phase.workbook,
    })

    const picked = await pickedUses(transaction, project, {
      workbook,
      replacesVersionId: replacesVersionId!,
      before,
      after,
      changed,
      started,
    })

    const changes = usedBy(
      phase.workbook,
      started,
      [...changed, ...picked.changed],
      picked.uses
    )

    if (changes.length === 0) {
      continue
    }

    await transaction.insert(phaseMarks).values({
      changeRequestId,
      projectId: project.id,
      workbook: phase.workbook,
      changes,
      markedAt: now,
    })

    for (const { id: recordId, toolId } of started) {
      const sources = new Set(
        changes
          .filter(({ usedIn }) => usedIn.includes(toolId))
          .map((change) => change.toolId)
      )

      await writeAudit(
        transaction,
        {
          recordId,
          projectId: project.id,
          actor,
          action: "built_on_change",
          // The same day as the approval's other lines on the records.
          at: now,
        },
        records
          .filter((source) => sources.has(source.toolId))
          .map((source) => ({
            field: "built_on_change",
            oldValue: null,
            newValue: { id: changeRequestId, recordId: source.id },
          }))
      )
    }

    marked.push(phase)
  }

  return marked
}

// Closes every open mark on a phase that is approved, inside that approval: the
// supervisor looked at all of it.
export async function closeMarks(
  by: By,
  { workbook, version, now }: { workbook: Workbook; version: number; now: Date }
): Promise<void> {
  const { transaction, actor, project } = by

  const closed = await transaction
    .update(phaseMarks)
    .set({ closedBy: actor, closedAt: now, closedVersion: version })
    .where(
      and(
        eq(phaseMarks.projectId, project.id),
        eq(phaseMarks.workbook, workbook),
        isNull(phaseMarks.closedAt)
      )
    )
    .returning()

  for (const mark of closed) {
    await auditMark(by, mark, { closed: "approved", version })
    await clearAnswered(transaction, mark)
  }
}
