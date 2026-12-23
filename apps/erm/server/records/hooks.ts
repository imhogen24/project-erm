// The ERM's record hooks: what records do for particular ERM tools, which the
// engine calls at fixed points (@imhogen/engine/records/hooks). Loaded once as
// the ERM starts (instrumentation.ts), and by its test setup and scripts.
import { eq } from "drizzle-orm"

import { intakeSubmissions } from "@/db/schema"
import { IN_PROCESS_QC, qcProblems } from "@/lib/in-process-qc"
import {
  INCOMING_INSPECTION,
  inspectionProblems,
} from "@/lib/incoming-inspection"
import { ROUTING_TRAVELER } from "@/lib/routing-traveler"
import { coatingHeld } from "@/server/fabrication/batch-qc"
import { mayReadRequest } from "@/server/intake/preview"
import { valueOf } from "@/server/intake/request-sheet"
import { defineRecordHooks } from "@imhogen/engine/records/hooks"
import { ownRows } from "@imhogen/engine/records/review"

defineRecordHooks({
  // D8.4's coat waits for a D8.5 that clears the batch.
  signOffHeld: (toolId, payload, row) =>
    toolId === ROUTING_TRAVELER ? coatingHeld(payload, row) : undefined,

  // D7.6's inspection of each item received, and D8.5's batch never cleared
  // with a point failed.
  reviewProblems: (toolId, payload) => {
    switch (toolId) {
      case INCOMING_INSPECTION: {
        return inspectionProblems(payload)
      }

      case IN_PROCESS_QC: {
        return qcProblems({ ...payload, ...ownRows(toolId, payload) })
      }

      default: {
        return []
      }
    }
  },

  // The ERM's saved copy of the client's website form.
  webRequest: async (database, projectId) => {
    const [copy] = await database
      .select({
        track: intakeSubmissions.serviceTrack,
        submission: intakeSubmissions.submission,
      })
      .from(intakeSubmissions)
      .where(eq(intakeSubmissions.projectId, projectId))

    return copy
      ? {
          track: copy.track,
          answer: (column) => valueOf(copy.submission, column),
        }
      : undefined
  },

  // Whoever may read D1.1, where the request is shown.
  readsWebRequest: (roles) => mayReadRequest([...roles]),
})
