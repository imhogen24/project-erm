// The ERM's record hooks: what records do for particular ERM tools, which the
// engine calls at fixed points (@imhogen/engine/records/hooks). Loaded with
// the ERM's tools by lib/tools.ts, and by the test setup.
import { eq } from "drizzle-orm"

import { intakeSubmissions } from "@/db/schema"
import { COMPLETION_NOTICE } from "@/lib/completion-notice"
import { DRAFTING_ASSIGNMENT } from "@/lib/drafting-assignment"
import { HANDOVER_CERTIFICATE } from "@/lib/handover-certificate"
import { IN_PROCESS_QC, qcProblems } from "@/lib/in-process-qc"
import {
  INCOMING_INSPECTION,
  inspectionProblems,
} from "@/lib/incoming-inspection"
import { PROJECT_CLOSURE } from "@/lib/project-ledger-closure"
import { ROUTING_TRAVELER } from "@/lib/routing-traveler"
import { TEAM_ASSIGNMENT } from "@/lib/team-assignment"
import { VAULT_LOCK } from "@/lib/vault-lock"
import { lockHandover } from "@/server/delivery/handover-certificate"
import { lockArchive } from "@/server/documentation/vault-lock"
import {
  coatingClearedError,
  coatingHeld,
  routingTravelerOnSubmit,
} from "@/server/fabrication/batch-qc"
import { completionSignErrors } from "@/server/fabrication/completion"
import { freeWorkCells } from "@/server/fabrication/hub"
import { mayReadRequest } from "@/server/intake/preview"
import { valueOf } from "@/server/intake/request-sheet"
import { sendNotificationEmails } from "@/server/notifications/raise"
import { qualityOnLock } from "@/server/quality/on-lock"
import { figuresOnLock } from "@/server/records/figures-on-lock"
import { unmetKeptRows } from "@/server/records/kept-rows"
import { startOf } from "@/server/records/start-of"
import { submittedValues } from "@/server/records/submitted-values"
import { announceWorkResumed } from "@/server/records/work-resumed"
import { closeProject } from "@/server/support/project-ledger-closure"
import { joinRoster } from "@/server/team/team-assignment"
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

  startOf,

  submittedValues,

  submitProblems: unmetKeptRows,

  signOffRefused: (database, record, row) =>
    record.toolId === ROUTING_TRAVELER
      ? coatingClearedError(database, record.projectId, record.payload, row)
      : Promise.resolve(undefined),

  // D8.6's QA Officer and Lead Engineer sign only with the rework row Done,
  // no batch held and every traveler approved.
  signProblems: async (database, record) =>
    record.toolId === COMPLETION_NOTICE
      ? completionSignErrors(database, record.projectId, record.payload)
      : [],

  // A D8.4 batch held by a D8.5 locked since it was submitted is not approved
  // until a later inspection clears it.
  approveProblems: async (database, record) =>
    record.toolId === ROUTING_TRAVELER
      ? (
          await routingTravelerOnSubmit(
            database,
            record.projectId,
            record.payload
          )
        ).errors
      : [],

  valuesOnLock: figuresOnLock,

  // A locked team assignment (D4.3), or Tier 3's drafting assignment
  // (T3.D4.8a), adds its roster to the project.
  joinOnLock: async (transaction, record) =>
    record.toolId === TEAM_ASSIGNMENT || record.toolId === DRAFTING_ASSIGNMENT
      ? joinRoster(transaction, record.projectId, record.payload)
      : [],

  onLock: async (transaction, actor, record, now) => {
    const emails = [
      ...(await qualityOnLock(transaction, record)),
      ...(await announceWorkResumed(transaction, actor, record)),
    ]

    // The project leaves fabrication: its machines go Idle.
    if (record.toolId === COMPLETION_NOTICE) {
      await freeWorkCells(transaction, actor, record.projectId)
    }

    // The project's CAD archive is locked (the archive screen).
    if (record.toolId === VAULT_LOCK) {
      await lockArchive(transaction, actor, record.projectId, now)
    }

    // The project is closed for good.
    if (record.toolId === PROJECT_CLOSURE) {
      await closeProject(
        transaction,
        actor,
        record.projectId,
        record.payload,
        now
      )
    }

    // The machine is handed over, and its warranty starts.
    if (record.toolId === HANDOVER_CERTIFICATE) {
      emails.push(...(await lockHandover(transaction, actor, record)))
    }

    return emails
  },

  sendEmails: sendNotificationEmails,
})
