import type { Reader } from "@imhogen/engine/permissions"

import { supervisorOn } from "@/server/projects/project-people"
import { openReplacementOf } from "@/server/supervisors/replacements"
import { confirmedRequestOf } from "@/server/supervisors/request-rows"

import {
  NEW_SUPERVISOR_BEING_CHOSEN,
  NO_CONFIRMED_SUPERVISOR,
  notAcceptedYet,
} from "./phase-errors"

// Why nobody can decide a project's phases now, as its Team page has it. Asked
// once isConfirmedSupervisor said no.
export async function whyNoSupervisor(
  database: Reader,
  projectId: string
): Promise<string> {
  if (await supervisorOn(database, projectId)) {
    return NO_CONFIRMED_SUPERVISOR
  }

  const chosen = await confirmedRequestOf(database, projectId)

  if (chosen) {
    return notAcceptedYet(chosen.supervisorName)
  }

  return (await openReplacementOf(database, projectId))
    ? NEW_SUPERVISOR_BEING_CHOSEN
    : NO_CONFIRMED_SUPERVISOR
}
