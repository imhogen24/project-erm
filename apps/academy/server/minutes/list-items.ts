import type { ActionContext } from "@imhogen/engine/context"
import { getTool } from "@imhogen/engine/tools/registry"

import type { ProjectPhase } from "@/db/schema"
import { dayIn, zoneOr } from "@/lib/minutes/meeting-time"
import { readLink } from "@/lib/minutes/record-link"
import type { ProjectItems } from "@/lib/minutes/shown"
import { whyNotStatus } from "@/lib/minutes/steps"
import { phasePath, toolPath } from "@/lib/project-paths"

import { doerOf, openMinutes, standingOf } from "./access"
import { finishedItems } from "./finished-items"

// The page of a linked record, or none once its phase was taken away.
function pathOf(
  link: string,
  projectId: string,
  phases: readonly Pick<ProjectPhase, "workbook">[]
): string | undefined {
  const read = readLink(link)

  if (!read) {
    return undefined
  }

  const isOpened = (workbook: string | undefined) =>
    phases.some((phase) => phase.workbook === workbook)

  if (read[0] === "check") {
    return isOpened(read[1]) ? phasePath(projectId, read[1]) : undefined
  }

  return isOpened(getTool(read[1])?.workbook)
    ? toolPath(projectId, read[1])
    : undefined
}

// The view Tasks: every item of the project's finished minutes, for anyone on it, and
// whose status this person may change.
export async function listItems({
  ctx,
  input: { projectId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<ProjectItems> {
  const opened = await openMinutes({ ctx, projectId })
  const doer = doerOf(opened, ctx.actor)
  const items = await finishedItems(ctx.database, projectId)

  return {
    items: items.map(
      ({ minutes, personId, personName, link, linkName, ...item }) => {
        const path = link ? pathOf(link, projectId, opened.phases) : undefined

        return {
          minutesId: minutes.id,
          minutesTitle: minutes.title,
          id: item.id,
          kind: item.kind,
          statement: item.statement,
          link:
            linkName === null
              ? null
              : { name: linkName, ...(path !== undefined && { path }) },
          person: personName,
          isMine: personId === ctx.actor,
          date: item.date,
          isPast:
            item.date !== null &&
            item.date < dayIn(now, zoneOr(minutes.timeZone ?? undefined)),
          priority: item.priority,
          status: item.status,
          mayChange:
            item.status !== null &&
            whyNotStatus(
              {
                state: minutes.state,
                standing: standingOf(opened, minutes),
                personId,
              },
              doer
            ) === undefined,
        }
      }
    ),
  }
}
