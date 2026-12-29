import { createHash } from "node:crypto"
import { statSync } from "node:fs"
import path from "node:path"
import { packageScriptFor, startingFiles } from "@/lib/delivery-transmittal"
import { revisedFiles } from "@/lib/revised-tdp"
import { PASS as POINT_PASS, REWORK, startingPoints } from "@/lib/in-process-qc"
import {
  DONE as CHECK_DONE,
  PENDING as CHECK_PENDING,
  qaChecks,
  supervisorChecks,
} from "@/lib/completion-notice"
import { differenceText } from "@imhogen/engine/fields/computed-columns"
import { FAIL as AUDIT_FAIL, PASS as AUDIT_PASS } from "@/lib/dimensional-audit"
import { FAIL as LOAD_FAIL, PASS as LOAD_PASS } from "@/lib/load-function-test"
import { MAJOR, REWORK as NCR_REWORK, USE_AS_IS } from "@/lib/ncr"
import {
  FAIL as VISUAL_FAIL,
  NOT_APPLICABLE,
  PASS as VISUAL_PASS,
  surfaceChecks,
} from "@/lib/visual-inspection"
import {
  FAIL as QA_FAIL,
  PASS as QA_PASS,
  prepChecks,
} from "@/lib/qa-checklist"
import { stages as travelerStages } from "@/lib/routing-traveler"
import { revisionChecks } from "@/lib/revision-qa"
import { closingTasks } from "@/lib/phase-closure"
import { digitalAssets, technicalBaseline } from "@/lib/drafting-assignment"
import { declarationTerms, termKeys } from "@/lib/acceptance-form"
import { MEETING_WHEN, presentationScriptFor } from "@/lib/presentation-invite"
import { fillText } from "@imhogen/engine/tools/placeholders"
import { closureAssignee, closureTasks } from "@/lib/presentation-notes"
import { trainingModules } from "@/lib/training-syllabus"
import {
  NEEDS_RETRAINING,
  PASS as TASK_PASS,
  competencyTasks,
} from "@/lib/competency-log"
import {
  PENDING as TICKET_PENDING,
  RESOLVED,
  SUPPORT_TRACKER,
} from "@/lib/support-tracker"

import { z } from "zod"

import type { JsonObject, JsonValue } from "@/db/schema"

import {
  DONE as INVOICE_DONE,
  FAIL,
  NO,
  PASS,
  PENDING,
  YES as INVOICE_YES,
  conversionTasks,
  qualityChecks,
} from "@/lib/approved-invoice"
import { DONE, defaultAgenda, preMeetingChecks } from "@/lib/calendar-agenda"
import { schedulingEmail } from "@/lib/meeting-proposal"
import { commercialCriteria, technicalCriteria } from "@/lib/capability"
import { capabilityDomains } from "@/lib/feasibility"
import { reviewDirectives } from "@/lib/internal-review"
import { conclusionQuestions } from "@/lib/risk"
import { handoffChecklist, handoffDirectives } from "@/lib/handoff"
import { needsCategories, specCategories } from "@/lib/needs-assessment"
import { contractDefaults, standardClauses } from "@/lib/standard-contract"
import {
  appendices,
  coreVariables,
  legalDirectives,
  paymentSchedules,
  phases,
} from "@/lib/initial-draft"
import { ipOptions } from "@/lib/t3-contract"
import {
  CONTRACT_ADMIN,
  DONE as TASK_DONE,
  archiveTasks,
  contractVariables,
} from "@/lib/baseline"
import {
  APPROVED_FOR_CLIENT,
  macroRisks,
  signOffCheckpoints,
} from "@/lib/executive-review"
import { deliverableCategories, projectMilestones } from "@/lib/pm-review"
import {
  OVERHEAD_MET,
  financialElements,
  paymentMilestones,
  riskProtections,
} from "@/lib/finance-review"
import {
  t3Deliverables,
  t3Exclusions,
  t3PricingLines,
} from "@/lib/project-brief"
import { qualityGateQuestions } from "@/workbooks/wb01/tools/t3-d1-3a"
import { lifePhases } from "@/workbooks/wb05/tools/p1-2"
import { systemCategories } from "@/workbooks/wb05/tools/p1-4"
import { constraintContexts } from "@/workbooks/wb05/tools/p1-5"
import { specificationCategories } from "@/workbooks/wb05/tools/p1-6"
import { planSteps, reviewAreas } from "@/workbooks/wb05/tools/p2-1"
import { controlPoints as believeCheckpoints } from "@/workbooks/wb05/tools/p4-3"
import {
  controlPoints,
  designPhases,
  meetingTypes,
  metrics,
  milestones,
  resourceTypes,
} from "@/workbooks/wb05/tools/p2-2"

import {
  ACCEPTED_AS_IS,
  REQUESTED_NEGOTIATION,
  scriptFor,
  subjectFor,
} from "@/lib/transmittal"
import { YES, inviteScriptFor } from "@/lib/negotiation-invite"
import { VAULT_VERIFIED, handoverChecks } from "@/lib/handover-notice"
import {
  DAMAGED,
  INTACT,
  inspectionPoints,
} from "@/lib/post-transit-inspection"
import { COMPLETED, walkthroughFeatures } from "@/lib/site-acceptance"
import { handoverTermKeys, handoverTerms } from "@/lib/handover-certificate"
import { TERMS_AGREED } from "@/lib/negotiation-notes"
import { UPDATED, finalTasks } from "@/lib/final-contract"
import { APP_PLATFORM, SCAN, financeTasks } from "@/lib/executed-contract"
import { vaultDocuments } from "@/lib/archive"
import { DONE as ACCESS_DONE, workspaces } from "@/lib/access-log"
import { briefingTopics } from "@/lib/kickoff-deck"
import { kickoffScriptFor } from "@/lib/kickoff-invite"
import {
  complianceRules,
  paymentMilestones as termsMilestones,
} from "@/lib/payment-terms"
import { PROCEED } from "@/lib/billing-trigger"
import { standardTerms } from "@/lib/request-for-quotation"
import { formatNumber, sequences } from "@/lib/sequences"
import {
  CLIENT_ROLE,
  COURIER,
  DIGITAL,
  IMHOGEN_ROLE,
  SIGNED,
  signatureScriptFor,
} from "@/lib/signature-contract"
import {
  CONTINUE_WAITING,
  PROCEED as BANK_PROCEED,
  YES as FUNDS_YES,
  accountChecked,
} from "@/lib/bank-statement-log"
import { companyBank } from "@/lib/company"
import { scriptFor as transmittedScript } from "@/lib/transmitted-invoice"
import {
  DONE as ACCOUNTING_DONE,
  YES as RECONCILED_YES,
  accountingTasks,
  matchingOf,
} from "@/lib/reconciled-payment"
import { BANK_TRANSFER, receiptScriptFor } from "@/lib/payment-receipt"
import { financialStatuses } from "@/lib/payment-record"
import { DONE as LAUNCH_DONE, launchTasks } from "@/lib/initiation"
import { ghs } from "@/lib/cost-estimation"
import {
  DONE as ROUTING_DONE,
  PENDING as ROUTING_PENDING,
  routingTasks,
} from "@/lib/unblock-notice"
import {
  NO as OVERDUE_NO,
  YES as OVERDUE_YES,
  escalationSteps,
  penaltyOf,
  shownDays,
} from "@/lib/overdue-account"
import { addDays } from "@imhogen/engine/fields/follow-dates"
import { DEV_LOCKED, DEV_UNLOCKED } from "@/server/workflow/dev-unlocked"
import { opensByJob } from "@imhogen/engine/workflow/workflow"
import {
  APPROVED,
  maintenanceSections,
  userManualSections,
} from "@/lib/technical-authoring"
import { VERIFIED, deliverables } from "@/lib/technical-data-package"
import { vaultChecks } from "@/lib/vault-lock"
import { qualityGates } from "@/lib/stage-verification"
import { allTools } from "@/workbooks"

import { loginFor, staffWith } from "./people"
import {
  ACCEPTED_AS_IS_PROJECT,
  INVOICE_APPROVED_PROJECT,
  INVOICE_DRAFTED_PROJECT,
  INVOICE_SENT_BACK_PROJECT,
  INVOICE_SENT_PROJECT,
  BANK_WAITING_PROJECT,
  BANK_FEE_PROJECT,
  HALF_PAID_PROJECT,
  RECEIPT_SENT_PROJECT,
  ADVANCE_OVERDUE_PROJECT,
  UNBLOCK_SUBMITTED_PROJECT,
  UNBLOCK_APPROVED_PROJECT,
  ENGINEER_BOOKED_PROJECT,
  DIAGRAM_SUBMITTED_PROJECT,
  OPERATIONS_SUBMITTED_PROJECT,
  DRAWING_SUBMITTED_PROJECT,
  FUNCTIONS_SUBMITTED_PROJECT,
  EVOKED_SUBMITTED_PROJECT,
  FUNCTION_DIAGRAM_SUBMITTED_PROJECT,
  MATRIX_SUBMITTED_PROJECT,
  EVOKED_MATRIX_SUBMITTED_PROJECT,
  CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
  EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
  BELIEVE_SUBMITTED_PROJECT,
  TOPOLOGY_SKIPPED_PROJECT,
  TOPOLOGY_SUBMITTED_PROJECT,
  ICONIC_SUBMITTED_PROJECT,
  ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT,
  CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT,
  PRELIMINARY_LAYOUT_SUBMITTED_PROJECT,
  DEFINITIVE_LAYOUT_SUBMITTED_PROJECT,
  PART_SPECIFICATION_SUBMITTED_PROJECT,
  CAD_PART_LIST_SUBMITTED_PROJECT,
  ASSEMBLY_TREE_SUBMITTED_PROJECT,
  EDDMS_HUB_SUBMITTED_PROJECT,
  STANDARD_COMPONENTS_SUBMITTED_PROJECT,
  MASTER_MODEL_SUBMITTED_PROJECT,
  DRAFTING_EXECUTION_SUBMITTED_PROJECT,
  FINAL_QA_SUBMITTED_PROJECT,
  RENDER_MANIFEST_SUBMITTED_PROJECT,
  DELIVERY_SENT_PROJECT,
  PRESENTATION_SENT_PROJECT,
  MINUTES_SIGNED_PROJECT,
  FEEDBACK_SIGNED_PROJECT,
  REVISION_LOG_SIGNED_PROJECT,
  SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
  REVISION_TICKETS_SIGNED_PROJECT,
  REVISED_TDP_SIGNED_PROJECT,
  REVISION_QA_SENT_BACK_PROJECT,
  REVISION_QA_SUBMITTED_PROJECT,
  ACCEPTANCE_SENT_PROJECT,
  ACCEPTANCE_REVISIONS_PROJECT,
  PHASE_CLOSED_PROJECT,
  BOM_SUBMITTED_PROJECT,
  PROCUREMENT_SUBMITTED_PROJECT,
  RFQS_SIGNED_PROJECT,
  VENDOR_SELECTION_SUBMITTED_PROJECT,
  PURCHASE_ORDER_SUBMITTED_PROJECT,
  PURCHASE_ORDER_SIGNED_PROJECT,
  INSPECTION_SUBMITTED_PROJECT,
  INSPECTION_FOLLOW_UP_PROJECT,
  LEDGER_SUBMITTED_PROJECT,
  SHIFT_CHECKED_PROJECT,
  BRIEFING_SIGNING_PROJECT,
  WORK_ORDER_SUBMITTED_PROJECT,
  BATCH_HELD_PROJECT,
  TRAVELER_SUBMITTED_PROJECT,
  INSPECTIONS_PROJECT,
  COMPLETION_READY_PROJECT,
  COMPLETION_SUBMITTED_PROJECT,
  QA_PREP_PROJECT,
  QA_LOCKED_PROJECT,
  VISUAL_FAILED_PROJECT,
  VISUAL_PASSED_PROJECT,
  AUDIT_SUBMITTED_PROJECT,
  AUDIT_PASSED_PROJECT,
  LOAD_FAILED_PROJECT,
  NCR_SUBMITTED_PROJECT,
  NCR_DECIDED_PROJECT,
  REWORK_SUBMITTED_PROJECT,
  REWORK_TAGGED_PROJECT,
  REWORK_APPROVED_PROJECT,
  RELEASE_READY_PROJECT,
  RELEASE_OPEN_PROJECT,
  RELEASE_SUBMITTED_PROJECT,
  RELEASE_LE_SIGNED_PROJECT,
  DELIVERY_SUBMITTED_PROJECT,
  DELIVERY_CLEARED_PROJECT,
  AS_BUILT_SUBMITTED_PROJECT,
  AUTHORING_OPEN_PROJECT,
  AUTHORING_SUBMITTED_PROJECT,
  PACKAGE_OPEN_PROJECT,
  PACKAGE_SUBMITTED_PROJECT,
  VAULT_OPEN_PROJECT,
  VAULT_SUBMITTED_PROJECT,
  LESSONS_OPEN_PROJECT,
  LESSONS_SUBMITTED_PROJECT,
  WAYBILL_OPEN_PROJECT,
  WAYBILL_SIGNED_PROJECT,
  TRANSIT_OPEN_PROJECT,
  TRANSIT_SUBMITTED_PROJECT,
  ACCEPTANCE_OPEN_PROJECT,
  ACCEPTANCE_SUBMITTED_PROJECT,
  CERTIFICATE_OPEN_PROJECT,
  CERTIFICATE_CLIENT_PROJECT,
  CERTIFICATE_HE_PROJECT,
  BILLING_OPEN_PROJECT,
  BILLING_SUBMITTED_PROJECT,
  LATE_DELIVERY_PROJECT,
  BILLED_PROJECT,
  TRAINING_OPEN_PROJECT,
  TRAINING_SUBMITTED_PROJECT,
  COMPETENCY_PROJECT,
  SUPPORT_OPEN_PROJECT,
  SUPPORT_FINAL_PROJECT,
  HANDOVER_OPEN_PROJECT,
  HANDOVER_SUBMITTED_PROJECT,
  HANDED_OVER_PROJECT,
  HANDED_OVER_EARLIER_PROJECT,
  OVERDUE_LOGGED_PROJECT,
  OVERDUE_SUBMITTED_PROJECT,
  OVERDUE_HALTED_PROJECT,
  PAPER_SIGNED_PROJECT,
  TRIGGER_APPROVED_PROJECT,
  TRIGGER_WAITING_PROJECT,
  approverOf,
  client,
  currentToolFor,
  NEEDS_TEAM,
  BROKEN_TEAM_PROJECT,
  requestIdOf,
  routeOf,
  seedProjectNamed,
  testProjectName,
  testProjects,
  toolProjectName,
  toolProjects,
  type SeedProject,
  type ToolStage,
} from "./projects"

// Where each project has got to in Workbook 1. A tool only opens once the one
// before it is locked, so each project's records run in order from D1.1.
//
// The projects for the tool being built (CURRENT_TOOL in projects.ts) have
// every tool before it locked, and the tool itself not started, submitted for
// approval, or approved. The Every Tool Locked projects have every tool built
// locked, and the Every Tool Unlocked ones only the client's web form. Each
// Test project has every tool before its own locked, so its tool is open.

// Approved is a record signed in turn whose approving signature is given
// and whose last one is not, such as D7.5 once the FO signs.
export type SeedState = "draft" | "submitted" | "approved" | "locked"

export type SeedRecord = {
  toolId: string
  // The payment milestone cycle of a tool run once per milestone, such as
  // D3.3. Left out, cycle 1.
  cycle?: number
  state: SeedState
  // Days after the request arrived that the record was started.
  day: number
  payload: JsonObject
  // Why an approver sent a draft back, shown to the writer on the tool page.
  sentBackReason?: string
  // Handle of the person who submitted the record, when it is not the default
  // writer of the tool (e.g. a PM who also held LE).
  submittedByHandle?: string
}

export type SeedChangeRequest = {
  toolId: string
  // Days after the request arrived.
  day: number
  reason: string
}

// A comment the team left on a tool, with its replies, each said by whoever
// holds the role. Hours are after the tool was started.
export type SeedComment = {
  toolId: string
  role: "OM" | "PM"
  hour: number
  body: string
  resolved?: boolean
  replies?: { role: "OM" | "PM"; hour: number; body: string }[]
}

type File = { label: string; date: string; slug: string }

// D1.1 is the client's web form; the record holds the files they attached.
// It locks the moment the client submits it.
function d11(files: File[]) {
  return {
    attachedFiles: files.map((file) => ({
      label: file.label,
      dateUploaded: file.date,
      fileLink: `https://utfs.io/f/${file.slug}`,
    })),
  }
}

const checks = [
  "Is the notification readable and free of malicious links?",
  "Does the request broadly align with IMHOGEN's services?",
  "Is the contact information apparently valid and legible?",
]

function d12(
  files: File[],
  answers: [status: "Pass" | "Fail", notes: string][],
  decision: "Proceed to D1.3" | "Reject as Spam"
) {
  return {
    digitalRecords: files.map((file) => ({ fileName: file.label })),
    triageChecklist: checks.map((check, index) => ({
      check,
      status: answers[index]![0],
      reviewerNotes: answers[index]![1],
    })),
    triageDecision: decision,
  }
}

const allPass = (
  notes: [string, string, string]
): [status: "Pass", notes: string][] => notes.map((note) => ["Pass", note])

function d13(parts: {
  core: [purpose: string, deliverables: string, constraints?: string]
  operands: Record<"M" | "E" | "I" | "L", [input: string, output: string]>
  operators: [
    human: string,
    technical: string,
    environment: string,
    information: string,
    management: string,
  ]
  missing: [item: string, assignee: string, status: string][]
}) {
  const coreLabels = [
    "Primary Purpose / Business Goal",
    "Main Deliverables Requested",
    "Specific Constraints Noted",
  ]

  const operatorLabels = [
    "Human System",
    "Technical System",
    "Active Environment",
    "Information System",
    "Management System",
  ]

  return {
    coreObjectives: coreLabels.map((item, index) => ({
      item,
      description: parts.core[index] ?? "",
    })),
    operands: (["M", "E", "I", "L"] as const).map((operand) => ({
      operand,
      input: parts.operands[operand][0],
      output: parts.operands[operand][1],
    })),
    operators: operatorLabels.map((operator, index) => ({
      operator,
      description: parts.operators[index]!,
    })),
    missingInformation: parts.missing.map(([item, assignee, status]) => ({
      item,
      assignee,
      status,
    })),
  }
}

// Keeps one record's payload its own type, so the list of records is not
// widened into one shape.
function payloadOf(payload: JsonObject): JsonObject {
  return payload
}

// The next `count` weekdays, starting a few days from when the seed runs, as
// "2026-11-17".
function weekdaysAhead(count: number) {
  const days: string[] = []
  const day = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)

  while (days.length < count) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) {
      days.push(day.toISOString().slice(0, 10))
    }

    day.setUTCDate(day.getUTCDate() + 1)
  }

  return days
}

const [firstDay, secondDay, thirdDay] = weekdaysAhead(3)

// The meeting times the OM sent: always ahead of today, so the meeting the
// client agreed on is still to come.
const meetingSlots = [
  { date: firstDay!, time: "11:00", timeZone: "Africa/Accra" },
  { date: secondDay!, time: "14:00", timeZone: "Africa/Accra" },
  { date: thirdDay!, time: "10:00", timeZone: "Africa/Accra" },
]

// Sample records for every tool built.

type Stage = {
  name: string
  contact: string
  email: string
  title: string
  requestId: string
}

function stageOf(name: string): Stage {
  const project = seedProjectNamed(name)

  return {
    name,
    contact: project.client.name,
    email: project.client.email,
    title: "title" in project.request ? project.request.title : name,
    requestId: requestIdOf(project),
  }
}

function stageFiles(stage: Stage): File[] {
  const slug = stage.name.toLowerCase().replaceAll(" ", "-")

  return [
    { label: "Site photo", date: "2026-11-01", slug: `${slug}-site` },
    { label: "Sketch", date: "2026-11-01", slug: `${slug}-sketch` },
  ]
}

const stageTriage = allPass([
  "Plain text, both files open",
  "Within IMHOGEN's services",
  "Phone and email check out",
])

function stageD13(stage: Stage) {
  return d13({
    core: [
      `${stage.title}, built and commissioned on site.`,
      "Drawings, the built line, a test report and an O&M manual.",
      "Budget and timeline as on the web form.",
    ],
    operands: {
      M: ["Raw produce and clean water", "Finished product, bagged"],
      E: ["415 V supply, LPG", "Heat to the process, exhaust to the stack"],
      I: ["Operator settings", "Temperatures and alarms on a panel"],
      L: ["Operators on each shift", "None"],
    },
    operators: [
      "Two operators per shift and a supervisor",
      "Motors, burner, controls",
      "Open shed, hot and dusty",
      "Shift log",
      "The owner approves shutdowns",
    ],
    missing: [],
  })
}

function stageD14(stage: Stage) {
  return payloadOf({
    sentTo: stage.email,
    sentBy: loginFor("OM"),
    subject: `Acknowledgement of ${stage.title} request`,
    body: `Dear ${stage.contact},\n\nThank you for reaching out to IMHOGEN LTD. We have successfully received your project inquiry.\n\nBest regards`,
    dateSent: "2026-11-06",
    timeSent: "10:00",
    deliveryStatus: "Delivered",
  })
}

function stageD15(stage: Stage) {
  return payloadOf({
    slots: meetingSlots,
    offeredSlots: meetingSlots,
    sentToClientAt: new Date().toISOString(),
    emailText: schedulingEmail(
      {
        contact: stage.contact,
        title: stage.title,
        requestId: stage.requestId,
      },
      meetingSlots
    ),
    chosenSlot: 1,
    agreedDate: meetingSlots[0]!.date,
    agreedTime: meetingSlots[0]!.time,
    agreedTimeZone: meetingSlots[0]!.timeZone,
    clientConfirmed: true,
    platform: "Google Meet",
    meetingLink: "https://meet.google.com/abc-defg-hij",
    calendarInviteSent: false,
  })
}

function stageD16(stage: Stage) {
  return payloadOf({
    meetingDate: meetingSlots[0]!.date,
    meetingTime: meetingSlots[0]!.time,
    meetingTimeZone: meetingSlots[0]!.timeZone,
    platform: "Google Meet",
    meetingLink: "https://meet.google.com/abc-defg-hij",
    imhogenAttendees: [
      { personId: "role:OM", name: "Onboarding Manager", role: "OM" },
      { personId: "role:PM", name: "Project Manager", role: "PM" },
    ],
    clientAttendees: stage.contact,
    agenda: defaultAgenda,
    inviteSentAt: "2026-11-07T09:00:00.000Z",
    inviteSequence: 0,
    preMeetingChecks: preMeetingChecks.map((each) => ({
      ...each,
      status: DONE,
    })),
  })
}

function stageD17(stage: Stage) {
  return payloadOf({
    actualDate: meetingSlots[0]!.date,
    actualStartTime: meetingSlots[0]!.time,
    actualEndTime: "11:40",
    imhogenPresent: [{ name: staffWith("OM").name, present: true }],
    clientPresent: [{ name: stage.contact, present: true }],
    discussion: [
      {
        minutes: 15,
        topic: "Technical Requirements (Inputs/Outputs)",
        rawNotes: "Throughput and power supply confirmed as on the web form.",
        remarks: "Confirm the site's three-phase capacity.",
      },
    ],
    parkingLot: [],
    primaryOutcome: "Requirements are clear enough to assess.",
    clientNextStep: "Send the site's power bill.",
    imhogenNextStep: "Lead Engineer writes the needs assessment.",
  })
}

// The LE confirmed the first two inputs and the main function; the rest is
// left empty, as the form allows.
function stageD18() {
  const [material, energy, ...otherCategories] = needsCategories
  const [functional, ...otherSpecs] = specCategories

  return payloadOf({
    constraints: [
      {
        category: material,
        confirmed: "Paddy at 14 percent moisture, 1 t/h",
        remarks: "",
      },
      {
        category: energy,
        confirmed: "415 V three phase, 60 kW available",
        remarks: "Check the transformer rating",
      },
      ...otherCategories.map((category) => ({
        category,
        confirmed: "",
        remarks: "",
      })),
    ],
    designSpecs: [
      {
        category: functional!,
        requirement: "Mill 1 t/h of paddy",
        priority: "Fixed",
        tolerance: "± 10 percent",
      },
      ...otherSpecs.map((category) => ({ category })),
    ],
    leadEngineerSignature: {
      signedBy: "role:LE",
      signedAt: "2026-09-25T10:00:00.000Z",
    },
  })
}

const stageT3Intake = {
  sourceAssets: [
    {
      assetType: "Physical part",
      formatDescription: "The part in service on site",
      condition: "Worn but complete",
      actionRequired: "Measure on site",
      notes: "",
    },
  ],
  draftingSpecs: [
    {
      requirement: "3D Modelling",
      standard: "ISO",
      toleranceClass: "General",
      fileFormat: "STEP",
      notes: "",
    },
  ],
  qualityGate: qualityGateQuestions.map((question) => ({
    question,
    answer: "No",
    reason: "General tolerances are enough",
  })),
}

function stageT3D18a() {
  return payloadOf({
    equipment: [
      {
        tool: "Tape Measure",
        serial: "-",
        calibration: "-",
        accuracy: "Trusted supplier (Tolsen)",
        notes: "No calibration performed",
      },
    ],
    dimensions: [
      {
        feature: "Hopper outline",
        method: "Tape Measure",
        value: "2400 x 1800 x 1500",
        photo: "https://drive.example.com/konongo/outline",
        confidence: "Medium",
        notes: "Measured out to out",
      },
    ],
    photos: [
      {
        view: "All views captured",
        captured: "Yes",
        file: "https://drive.example.com/konongo/photos",
        quality: "Clear",
      },
    ],
    leadMeasurerSignature: {
      signedBy: "role:AE",
      signedAt: "2026-09-29T10:00:00.000Z",
    },
  })
}

// Every Tier 1 tool built, in order, as each stage project has it.
// The OM's internal review request, the four fixed reviews done and one the OM
// added, approved by the HE.
function stageD19() {
  return payloadOf({
    primaryObjective:
      "Confirm the information is accurate and the client's demands are realistic.",
    priority: "High",
    reviews: [
      ...reviewDirectives.map((each) => ({ ...each, status: "Passed" })),
      {
        category: "Site Access & Safety",
        reviewer: "Kojo Antwi",
        focus: "Can the crane reach the mill floor?",
        status: "Required",
      },
    ],
  })
}

// The Lead Engineer's capability assessment, signed and approved by the PM:
// capable with the schedule adjusted.
function stageD110() {
  const answered = (criteria: readonly string[], status: string) =>
    criteria.map((criterion) => ({
      criterion,
      status,
      justification: "Checked against the current team and workshop.",
    }))

  return payloadOf({
    technicalCapability: answered(technicalCriteria, "Yes"),
    additionalCapacity: [
      {
        criterion: "Mechanical / Structural Engineering Review",
        status: "Partial",
        justification: "The existing frame needs an engineering review.",
      },
    ],
    commercialAlignment: [
      ...answered(commercialCriteria, "Partial"),
      {
        criterion: "Import Duty on Parts",
        status: "Partial",
        justification: "The duty rate is not confirmed yet",
      },
    ],
    overallCapabilityStatus: "Partially Capable",
    primaryBottleneck: "The requested timeline against the core team's size.",
    assessorSignature: {
      signedBy: "role:LE",
      signedAt: "2026-09-30T10:00:00.000Z",
    },
  })
}

// The Lead Engineer's risk assessment, signed and approved by the PM: one
// risk, the four questions answered, a conditional go.
function stageD111() {
  return payloadOf({
    primaryObjective:
      "Assess the technical, schedule and commercial risks of the requested scope.",
    risks: [
      {
        category: "Requested timeline",
        description: "The full scope may not fit the client's timeline.",
        probability: "H",
        impact: "H",
        mitigation: "Agree a phased schedule before committing.",
        owner: "Project Manager",
      },
    ],
    conclusionQuestions: conclusionQuestions.map((question) => ({
      question,
      status: "Yes, Conditional",
      remarks: "Manageable with the phased schedule.",
    })),
    overallRiskProfile: "High, manageable with conditions.",
    goNoGoDecision: "Conditional Go",
    assessorSignature: {
      signedBy: "role:LE",
      signedAt: "2026-10-02T10:00:00.000Z",
    },
  })
}

// The Lead Engineer's feasibility report, signed and approved by the PM.
function stageD112() {
  return payloadOf({
    capability: capabilityDomains.map((domain) => ({
      domain,
      status: "Partial",
      findings: "Capable with the schedule adjusted.",
    })),
    criticalRisks: [
      {
        risk: "Requested timeline: the full scope may not fit it.",
        impact: "High",
        mitigation: "The contract sets a realistic, phased schedule.",
      },
    ],
    realisticTimeline: "8 weeks",
    costFloor: 80000,
    commercialNotes: "The complete scope needs about 8 weeks.",
    recommendation: "Feasible with a revised scope and timeline.",
    assessorSignature: {
      signedBy: "role:LE",
      signedAt: "2026-10-05T10:00:00.000Z",
    },
  })
}

// The Lead Engineer's scope of work, with its alignment meeting booked and
// the invite sent, signed and approved by the PM.
function stageD113() {
  const slot = { date: "2026-10-08", time: "10:00", timeZone: "Africa/Accra" }

  return payloadOf({
    vision: "A complete, controlled engineering documentation package.",
    includedScope: [
      {
        category: "Engineering Design / Reverse Engineering",
        description: "An accurate 3D model of the existing unit.",
        format: "Native CAD + STEP",
        phase: "Phase 1-2",
      },
    ],
    excludedScope: [
      {
        category: "Physical Fabrication",
        description: "Building further units is excluded.",
        reasoning: "This is a documentation engagement.",
      },
    ],
    phases: [
      {
        name: "Engineering Review & Scope Confirmation",
        activities: "Review measurements, confirm the documentation basis.",
        duration: "1 week",
        target: "Week 1",
      },
    ],
    clientResponsibilities: [
      {
        requirement: "Client Engineering Decision",
        description: "Choose as-is, modify or redesign.",
        due: "Before scope lock",
        status: "Done",
      },
    ],
    slots: [slot],
    offeredSlots: [slot],
    sentToClientAt: "2026-10-06T09:00:00.000Z",
    chosenSlot: 1,
    agreedDate: slot.date,
    agreedTime: slot.time,
    agreedTimeZone: slot.timeZone,
    clientConfirmed: true,
    platform: "Google Meet",
    meetingLink: "https://meet.google.com/abc-defg-hij",
    inviteSentAt: "2026-10-06T12:00:00.000Z",
    inviteSequence: 0,
    signature: {
      signedBy: "role:LE",
      signedAt: "2026-10-09T10:00:00.000Z",
    },
  })
}

// The Lead Engineer's cost estimate, above D1.12's GHS 80,000 floor and
// allocated in full to D1.13's one deliverable, signed by the LE and the PM.
function stageD114() {
  return payloadOf({
    labor: [
      { module: "Mechanical", days: 40, dailyRate: 1000, total: 40000 },
      { module: "Electronics", days: 20, dailyRate: 1000, total: 20000 },
    ],
    directCosts: [
      {
        item: "3D Printing Housing",
        quantity: 2,
        unitCost: 5000,
        total: 10000,
      },
    ],
    markups: [
      {
        category: "Project Management & QC",
        rate: 15,
        value: 9000,
        notes: "Applied to Base Labor",
      },
      {
        category: "Administrative Overhead",
        rate: 7,
        value: 4900,
        notes: "Fixed Institutional Cost",
      },
      {
        category: "Sustainability / Risk Margin",
        rate: 15,
        value: 10500,
        notes: "Varies by Project Risk (D1.11)",
      },
    ],
    allocations: [
      { deliverable: "Engineering Design / Reverse Engineering", cost: 94400 },
    ],
    totalProjectValue: 94400,
    costFloor: 80000,
    minimumOverheadMet: true,
    leadEngineerSignature: {
      signedBy: "role:LE",
      signedAt: "2026-10-12T10:00:00.000Z",
    },
    financeSignature: {
      signedBy: "role:PM",
      signedAt: "2026-10-13T10:00:00.000Z",
    },
  })
}

// The Lead Engineer's brief, from D1.13 and D1.14, signed by the LE and the
// PM.
function stageD115() {
  return payloadOf({
    targetStartDate: "2026-11-02",
    vision: "A complete, controlled engineering documentation package.",
    objectives: [
      { objective: "An accurate 3D model of the existing unit." },
      { objective: "Drawings the workshop can build from." },
    ],
    phases: [
      {
        phaseNo: "1",
        name: "Engineering Review & Scope Confirmation",
        deliverables: "Review measurements, confirm the documentation basis.",
        duration: "1 week",
        target: "Week 1",
      },
    ],
    budget: [
      {
        deliverable: "Engineering Design / Reverse Engineering",
        value: 94400,
        paymentSchedule: "40% at Contract Signing, 60% at Handover",
      },
    ],
    outOfScope: "Physical Fabrication: building further units is excluded.",
    clientDependencies:
      "Client Engineering Decision: choose as-is, modify or redesign.",
    headOfRdSignature: {
      signedBy: "role:LE",
      signedAt: "2026-10-15T10:00:00.000Z",
    },
    approverSignature: {
      signedBy: "role:PM",
      signedAt: "2026-10-16T10:00:00.000Z",
    },
  })
}

// The Lead Engineer's Tier 3 quote, signed by the LE.
function stageT3D115a() {
  return payloadOf({
    deliverables: t3Deliverables.map((each) => ({
      ...each,
      qty: 1,
      timeline: "2 weeks",
    })),
    pricing: [
      {
        description: t3PricingLines[0]!,
        rate: 500,
        qty: 80,
        subtotal: 40000,
      },
      {
        description: t3PricingLines[1]!,
        rate: 15000,
        qty: 1,
        subtotal: 15000,
      },
      {
        description: t3PricingLines[2]!,
        rate: 5000,
        qty: 1,
        subtotal: 5000,
        financeNotes: "Admin fee",
      },
    ],
    totalT3ProjectValue: 60000,
    exclusions: t3Exclusions.map((exclusion) => ({ exclusion })),
    leadEngineerSignature: {
      signedBy: "role:LE",
      signedAt: "2026-10-15T10:00:00.000Z",
    },
  })
}

// The Lead Engineer's handoff to contracting, signed by the LE and the PM.
function stageD116(briefTool: string) {
  return payloadOf({
    meetingDate: "2026-10-20",
    meetingTime: "10:00",
    scopeSummary:
      "IMHOGEN will model the existing unit in 3D and deliver a drawing set. Fabrication is excluded.",
    paymentTerms: "40% at Contract Signing, 60% at Handover",
    directives: handoffDirectives.map((each) => ({
      category: each.category,
      directive: "State it in the contract.",
      source: each.source === "D1.15" ? briefTool : each.source,
    })),
    checklist: handoffChecklist.map((each) => ({ ...each, status: "Done" })),
    engineeringRelease: {
      signedBy: "role:LE",
      signedAt: "2026-10-20T12:00:00.000Z",
    },
    contractingAcceptance: {
      signedBy: "role:PM",
      signedAt: "2026-10-21T10:00:00.000Z",
    },
  })
}

// The CA's standard contract template: the eight clauses with Limitation of
// Liability archived, one clause the CA added, and 40% on execution. Locked
// as the CA submitted it, since nobody approves D2.1.
function stageD21() {
  return payloadOf({
    lastLegalReviewDate: "2026-10-22",
    reviewedBy: staffWith("PM").name,
    jurisdiction: contractDefaults.jurisdiction,
    currency: contractDefaults.currency,
    executionPercentage: 40,
    clauses: [
      ...standardClauses.map((clause) => ({
        category: clause.category,
        text: clause.text,
        status:
          clause.category === "Limitation of Liability" ? "Archived" : "Active",
      })),
      {
        category: "Site Access",
        text: "The Client gives IMHOGEN safe access to the site during working hours.",
        status: "Active",
      },
    ],
  })
}

// The CA's initial draft contract, signed and submitted, which locked it, so
// D2.3 is open for the PM.
function stageD22() {
  const values = [client.organisation, client.name, "GHS 94,400.00", "8 weeks"]

  return payloadOf({
    draftedBy: staffWith("CA").name,
    draftDate: "2026-10-24",
    coreVariables: coreVariables.map((row, index) => ({
      variable: row.variable,
      value: values[index]!,
    })),
    paymentMilestones: paymentSchedules.map((milestone, index) => ({
      milestone,
      schedule: index === 0 ? "40% at Contract Signing, 60% at Handover" : "-",
    })),
    projectMilestones: phases.map((milestone, index) => ({
      milestone,
      timeline: index === 0 ? "1 week" : "-",
    })),
    deliverables: phases.map((phase) => ({
      deliverableNumber: phase,
      deliverable: `[${phase} Key Deliverables]`,
    })),
    legalDirectives: legalDirectives.map((category) => ({
      category,
      clause: "Stated in the contract.",
      location: "Section 4.1",
    })),
    appendices: appendices.map((row) => ({
      attachment: row.attachment,
      status: "Attached",
    })),
    initialDraftComplete: "Yes",
    readyForPmReview: "Yes",
    routingDate: "2026-10-24",
    caSignature: {
      signedBy: "role:CA",
      signedAt: "2026-10-24T10:00:00.000Z",
    },
  })
}

// The OM's Tier 3 contract mapping with Standard Release, signed by the FO,
// the PM and the client, which locked it, so D2.3 is open for the PM.
function stageT3D22a() {
  return payloadOf({
    ipElection: ipOptions.map((row, index) => ({
      picked: index === 0,
      option: row.option!,
      definition: row.definition!,
      ...(row.fee !== undefined && { fee: Number(row.fee) }),
    })),
    foSignature: { signedBy: "role:FO", signedAt: "2026-10-28T10:00:00.000Z" },
    pmSignature: { signedBy: "role:PM", signedAt: "2026-10-28T12:00:00.000Z" },
    clientSignature: {
      signedBy: "role:Client",
      signedAt: "2026-10-29T10:00:00.000Z",
    },
  })
}

// The PM's review of the draft, approved, signed and submitted, which locked
// it, so D2.4 is open for the FO. Tier 3 has no D1.15, so 4.0 holds the one
// row the PM filled in.
function stageD23() {
  return payloadOf({
    scopeVerification: deliverableCategories.map((category) => ({
      category,
      clauseRef: "Section 2.1",
      status: "Accurate",
    })),
    projectVerification: projectMilestones.map((milestone) => ({
      milestone,
      timeline: "As drafted",
      feasible: "Yes",
    })),
    clientDependencies: [
      {
        dependency: "Client must sign off on CAD before Fab",
        clauseRef: "Section 4.2",
        protected: "Yes",
      },
    ],
    operationalStatus: "Approved",
    dateReviewCompleted: "2026-11-02",
    signOffDate: "2026-11-02",
    pmSignature: {
      signedBy: "role:PM",
      signedAt: "2026-11-02T10:00:00.000Z",
    },
  })
}

// The FO's review of the draft, approved, signed and submitted, which locked
// it, so D2.5 follows for the Head of R&D / Ops. Row 2.2 holds D1.14's
// answer, filled in each time it is shown.
function stageD24() {
  return payloadOf({
    valueVerification: financialElements.map((element, index) => ({
      element,
      clauseRef: index === 1 ? `[${OVERHEAD_MET}]` : "Section 3.1",
      status: "Accurate",
    })),
    paymentVerification: paymentMilestones.map((milestone) => ({
      milestone,
      clauseRef: "Section 3.3",
      cashFlowSafe: "Yes",
    })),
    riskVerification: riskProtections.map((protection) => ({
      protection,
      clauseRef: "Section 8.1",
      protected: "Yes",
    })),
    commercialStatus: "Approved",
    dateReviewCompleted: "2026-11-04",
    signOffDate: "2026-11-04",
    foSignature: {
      signedBy: "role:FO",
      signedAt: "2026-11-04T10:00:00.000Z",
    },
  })
}

// The Head of R&D / Ops's review, approved for client transmission, signed
// and submitted, which locked it, so D2.6 follows for the CA.
function stageD25() {
  return payloadOf({
    signOffVerification: signOffCheckpoints.map((checkpoint) => ({
      checkpoint,
      status: "Verified",
    })),
    riskAssessment: macroRisks.map((risk) => ({
      ...risk,
      status: "Yes",
    })),
    strategicAlignment: "Yes",
    justification: "Establishes a foothold in agricultural processing.",
    executiveDecision: APPROVED_FOR_CLIENT,
    signOffDate: "2026-11-06",
    heSignature: {
      signedBy: "role:HE",
      signedAt: "2026-11-06T10:00:00.000Z",
    },
  })
}

// The CA's baseline, every task Done, signed and submitted, which locked it,
// so D2.7 is open for the CA to email the draft contract. The value is the
// tier's approved total: D1.15's on Tier 1, T3.D1.15a's on Tier 3.
function stageD26(value: string, floor: string) {
  const baselines = [value, "40%", "8 weeks", "30 Days Post-Delivery"]
  const limits = [floor, "35%", "7 weeks", "60 Days"]

  return payloadOf({
    lockExecutedBy: staffWith("CA").name,
    dateLocked: "2026-11-08",
    baseline: contractVariables.map((row, index) => ({
      variable: row.variable,
      baselineValue: baselines[index]!,
      absoluteLimit: limits[index]!,
    })),
    archiveTasks: archiveTasks.map((task) => ({
      task,
      assignee: CONTRACT_ADMIN,
      status: TASK_DONE,
    })),
    readyForTransmittal: "Yes",
    verificationDate: "2026-11-08",
    caSignature: {
      signedBy: "role:CA",
      signedAt: "2026-11-08T10:00:00.000Z",
    },
  })
}

// The CA's email of the draft contract to the client, sent without a
// follow-up, with the client's reply recorded and submitted, which locked it.
// Requested Negotiation opens D2.8 for the CA; Accepted as-is does not.
function stageD27(projectName: string, reply = REQUESTED_NEGOTIATION) {
  return payloadOf({
    sentTo: client.email,
    sentBy: staffWith("CA").name,
    dateSent: "2026-11-10",
    timeSent: "10:00",
    subject: subjectFor(projectName),
    quoteExpiry: "2026-12-10",
    script: scriptFor(client.organisation, projectName),
    followUpScheduled: "No",
    initialResponse: reply,
  })
}

// The CA's negotiation meeting invite, sent to the client for 1 December at
// 10:00 and submitted with every 4.0 answer Yes, which locked it and opened
// D2.9 for the meeting's notes.
function stageD28(projectName: string) {
  const when = "Tue, 1 Dec 2026, 10:00 GMT"

  return payloadOf({
    proposedDate: "2026-12-01",
    meetingTime: "10:00",
    platform: "Google Meet",
    meetingLink: "https://meet.google.com/abc-defg-hij",
    imhogenReps: "Lead PM & Head of R&D",
    clientReps: client.name,
    clientConcerns: "Wants a 10% discount and the timeline cut to 6 weeks.",
    hardLimits: "Advance Payment %: Absolute minimum 35% to cover initial BOM",
    script: inviteScriptFor(client.organisation, projectName)
      .replace(
        "[Insert 1-2 words on their concern,e.g.,the delivery timeline]",
        "the total value and timeline"
      )
      .replace("[Proposed Date & Time]", when),
    clientConfirmed: YES,
    preMeetHeld: YES,
    readyForMeeting: YES,
    inviteSentAt: "2026-11-12T10:00:00.000Z",
    inviteSequence: 0,
    inviteWhen: when,
  })
}

// The negotiation meeting's notes: two clauses the client challenged and
// what was agreed, one item left open, signed and submitted with Terms
// Agreed, which locked it and opened D2.10.
function stageD29() {
  return payloadOf({
    actualDate: "2026-12-01",
    startEndTime: "10:00 to 10:45",
    leadNegotiator: staffWith("CA").name,
    clientNegotiator: client.name,
    redlines: [
      {
        clause: "Sec 3.1 - Total Value",
        requestedChange: "Wants 10% discount on final price",
        baselineLimit: "Min viable is GHS 90,000",
        resolution: "Agreed to a discount down to the walk-away floor",
      },
      {
        clause: "Sec 4.1 - Timeline",
        requestedChange: "Wants delivery compressed to 6 weeks",
        baselineLimit: "Min 7 weeks",
        resolution: "IMHOGEN held firm at 7 weeks",
      },
    ],
    parkingLot: [
      {
        item: "Client legal to review the IP buyout wording",
        owner: "Client Legal Team",
        deadline: "2026-12-08",
      },
    ],
    meetingOutcome: TERMS_AGREED,
    nextSteps: "Contract Admin to apply the discount to the final contract.",
    leadSignature: {
      signedBy: "role:CA",
      signedAt: "2026-12-01T11:00:00.000Z",
    },
  })
}

// The finalized contract: D2.9's two concessions written into the contract,
// at the tier's own walk-away floor, the FO's re-check and the CA signed, and
// the tasks done, which locked it and opened D2.11. A contract accepted as it
// was has no amendments and no re-check.
function stageD210(finalValue: string | undefined) {
  if (!finalValue) {
    return payloadOf({
      editedBy: staffWith("CA").name,
      finalEditDate: "2026-11-20",
      amendments: [],
      finalTasks: finalTasks.map((task) => ({
        task,
        assignee: CONTRACT_ADMIN,
        status: TASK_DONE,
      })),
      readyForSignature: "Yes",
      caSignature: {
        signedBy: "role:CA",
        signedAt: "2026-11-20T10:00:00.000Z",
      },
    })
  }

  return payloadOf({
    editedBy: staffWith("CA").name,
    finalEditDate: "2026-12-03",
    amendments: [
      {
        concession: "Agreed to a discount down to the walk-away floor",
        section: "Section 3.1",
        newText: `Total Contract Value is ${finalValue}`,
        status: UPDATED,
      },
      {
        concession: "IMHOGEN held firm at 7 weeks",
        section: "Section 4.1",
        newText: "Total Project Timeline is 7 weeks from the advance payment",
        status: UPDATED,
      },
    ],
    financeSignature: {
      signedBy: "role:FO",
      signedAt: "2026-12-02T15:00:00.000Z",
    },
    finalTasks: finalTasks.map((task) => ({
      task,
      assignee: CONTRACT_ADMIN,
      status: TASK_DONE,
    })),
    readyForSignature: "Yes",
    caSignature: {
      signedBy: "role:CA",
      signedAt: "2026-12-03T10:00:00.000Z",
    },
  })
}

// The final contract sent and signed, which locked D2.11 and opened D2.12:
// in the app, the client then the HE; on paper, both dates recorded by the
// CA. The seed's contract is a web link, not a PDF uploaded in the ERM, so
// D2.12 starts without the files the app makes from one.
function stageD211(method: string) {
  const sent = {
    routingMethod: method,
    sentTo: `${client.name} ${client.email}`,
    imhogenSignatory: `${staffWith("HE").name}, Head of Engineering`,
    autoReminder: "Yes",
    finalContract: "https://utfs.io/f/imho-final-contract-client-test-ltd",
    script: signatureScriptFor(
      client.organisation,
      staffWith("CA").name,
      method
    ),
    dateDispatched: "2026-12-04",
    dispatchedAt: "2026-12-04T09:00:00.000Z",
    dispatchConfirmed: "2026-12-04T09:00:05.000Z",
  }

  if (method === COURIER) {
    return payloadOf({
      ...sent,
      signatories: [
        {
          signatory: "[Client Name]",
          role: CLIENT_ROLE,
          dateSigned: "2026-12-07",
          status: SIGNED,
        },
        {
          signatory: "[IMHOGEN Rep]",
          role: IMHOGEN_ROLE,
          dateSigned: "2026-12-08",
          status: SIGNED,
        },
      ],
    })
  }

  return payloadOf({
    ...sent,
    clientViewedAt: "2026-12-04T15:00:00.000Z",
    clientSignature: {
      signedBy: "role:Client",
      signedAt: "2026-12-05T10:00:00.000Z",
    },
    heViewedAt: "2026-12-05T12:00:00.000Z",
    heSignature: {
      signedBy: "role:HE",
      signedAt: "2026-12-06T09:00:00.000Z",
    },
  })
}

// D2.8 and D2.9 follow D2.7 only where the client asked to negotiate, and
// D2.10 there after D2.9, then D2.11: on paper on the project signed that
// way, in the app on the others.
function negotiated(
  name: string,
  day: number,
  finalValue: string
): SeedRecord[] {
  const accepted = name === ACCEPTED_AS_IS_PROJECT
  const method = name === PAPER_SIGNED_PROJECT ? COURIER : DIGITAL

  return [
    ...(accepted
      ? []
      : ([
          { toolId: "D2.8", state: "locked", day, payload: stageD28(name) },
          {
            toolId: "D2.9",
            state: "locked",
            day: day + 2,
            payload: stageD29(),
          },
        ] satisfies SeedRecord[])),
    {
      toolId: "D2.10",
      state: "locked",
      day: day + 4,
      payload: stageD210(accepted ? undefined : finalValue),
    },
    {
      toolId: "D2.11",
      state: "locked",
      day: day + 7,
      payload: stageD211(method),
    },
    {
      toolId: "D2.12",
      state: "locked",
      day: day + 9,
      payload: stageD212(
        method,
        name === ADVANCE_OVERDUE_PROJECT ? "2026-10-20" : undefined
      ),
    },
    {
      toolId: "D2.13",
      state: "locked",
      day: day + 10,
      payload: stageD213(),
    },
  ]
}

// The advance cleared on 20 Dec 2026: the CA recorded it, the FO signed that
// the money cleared and the PM gave the green light, which locked D2.14.
function stageD214() {
  return payloadOf({
    invoiceNumber: "IMHO-INV26-ADV-010",
    amountExpected: 37760,
    paymentDate: "2026-12-20",
    financeSignature: {
      signedBy: "role:FO",
      signedAt: "2026-12-20T15:00:00.000Z",
    },
    startDate: "2026-12-21",
    targetDate: "2027-06-21",
    launchTasks: launchTasks.map((row) => ({ ...row, status: LAUNCH_DONE })),
    authorized: "Yes",
    greenLightSignature: {
      signedBy: "role:PM",
      signedAt: "2026-12-21T09:00:00.000Z",
    },
  })
}

// D4.1's test project, where 2.2's D3.10 is signed, which opens Workbook 4.
const technicalNotesProject = () => testProjectName("Tier_1", "D4.1")

// The projects where Workbook 4 is open: D4.1's to D4.8's test projects,
// P1.1's to P4.1b's, where it is done, the projects whose P3a.1, P3a.2,
// P3a.3, P3b.1, P3b.2, P3b.3, P4.1a and P4.1b are submitted, and the project
// whose team is locked.
function inWorkbookFour(name: string) {
  return (
    name === technicalNotesProject() ||
    name === testProjectName("Tier_1", "D4.2") ||
    name === testProjectName("Tier_1", "D4.3") ||
    name === testProjectName("Tier_1", "D4.4") ||
    name === testProjectName("Tier_1", "D4.5") ||
    name === testProjectName("Tier_1", "D4.6") ||
    name === testProjectName("Tier_1", "D4.7") ||
    name === testProjectName("Tier_1", "D4.8") ||
    name === testProjectName("Tier_1", "P1.1") ||
    name === testProjectName("Tier_1", "P1.2") ||
    name === testProjectName("Tier_1", "P1.3") ||
    name === testProjectName("Tier_1", "P1.4") ||
    name === testProjectName("Tier_1", "P1.5") ||
    name === testProjectName("Tier_1", "P1.6") ||
    name === testProjectName("Tier_1", "P2.2") ||
    name === testProjectName("Tier_1", "P3a.1") ||
    name === testProjectName("Tier_1", "P3a.2") ||
    name === DIAGRAM_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P3a.3") ||
    name === OPERATIONS_SUBMITTED_PROJECT ||
    name === DRAWING_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P3b.1") ||
    name === FUNCTIONS_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P3b.2") ||
    name === EVOKED_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P3b.3") ||
    name === FUNCTION_DIAGRAM_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P4.1a") ||
    name === MATRIX_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P4.1b") ||
    name === EVOKED_MATRIX_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P4.2a") ||
    name === CONCEPT_SYNTHESIS_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P4.2b") ||
    name === EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "P4.3") ||
    name === BELIEVE_SUBMITTED_PROJECT ||
    topologyProjects.includes(name) ||
    organStructureProjects.includes(name) ||
    name === ENGINEER_BOOKED_PROJECT
  )
}

// D4.1 as the LE wrote it and the PM signed: a role and its days for each
// of D1.14's two modules.
function stageD41() {
  return payloadOf({
    targetStartDate: "2026-12-21",
    skills: [
      {
        module: "Mechanical",
        role: "Mid-Level CAD Engineer",
        days: 40,
        notes: "Must be prolific in Autodesk Inventor",
      },
      {
        module: "Electronics",
        role: "Junior Technician",
        days: 20,
        notes: "3D printing and basic soldering skills needed",
      },
    ],
    resources: [
      {
        category: "Software License",
        tool: "Autodesk Inventor 2025",
        duration: "40 Days",
        status: "Available",
      },
      {
        category: "Specialized Equipment",
        tool: "3D Printer (High Temp Resin)",
        duration: "3 Days",
        status: "Needs Procurement",
      },
      {
        category: "Testing Apparatus",
        tool: "Digital Anemometer / Thermal Camera",
        duration: "2 Days",
        status: "Available",
      },
    ],
    readyForRequest: "Yes",
    pmSignature: {
      signedBy: "role:PM",
      signedAt: "2026-12-23T09:00:00.000Z",
    },
  })
}

// D4.2 as the HE approved it: the AE for the Mechanical role's 15 days, and
// anyone free for the Electronics role, given to the LD.
function stageD42() {
  return payloadOf({
    resourceRequests: [
      {
        role: "Mid-Level CAD Engineer",
        preferredEngineer: staffWith("AE").name,
        dates: "04/01 to 22/01",
        days: 15,
      },
      {
        role: "Junior Technician",
        preferredEngineer: "Any available",
        dates: "11/01 to 22/01",
        days: 10,
      },
    ],
    conflictCheck: [
      { sn: "3.1", approved: "Yes" },
      { sn: "3.2", approved: "No", alternative: staffWith("LD").name },
    ],
    rolesApproved: "Yes",
    heSignature: {
      signedBy: "role:HE",
      signedAt: "2026-12-28T09:00:00.000Z",
    },
  })
}

// D4.3 as the HE signed it: the AE rostered for the Mechanical role's 15
// days and the LD for the Electronics role's 10, so another project's D4.2
// shows the AE's 15 days as their Current Utilization Status.
function stageD43() {
  return payloadOf({
    roster: [
      {
        role: "Mid-Level CAD Engineer",
        engineer: staffWith("AE").name,
        days: 15,
        phases: "Phases 1 & 2",
      },
      {
        role: "Junior Technician",
        engineer: staffWith("LD").name,
        days: 10,
        phases: "Phase 2 Only",
      },
    ],
    provisioning: [
      {
        engineer: staffWith("AE").name,
        asset: "Autodesk Inventor 2025",
        dateRequired: "2027-01-04",
        status: "Provisioned",
      },
    ],
    engineersLocked: "Yes",
    heSignature: {
      signedBy: "role:HE",
      signedAt: "2026-12-30T09:00:00.000Z",
    },
  })
}

// D4.4 as the HE signed it and the PM approved it: every workspace set up,
// checked and Done.
function stageD44() {
  return payloadOf({
    accessChecklist: workspaces.map(({ workspace, action }) => ({
      workspace,
      action,
      verified: "Yes",
      status: ACCESS_DONE,
    })),
    engineersConfirmed: "Yes",
    adminSignature: {
      signedBy: "role:HE",
      signedAt: "2027-01-02T09:00:00.000Z",
    },
  })
}

// D4.5 as the PM signed it: the deck uploaded and every topic in it.
function stageD45() {
  return payloadOf({
    deck: "https://utfs.io/f/imho-kickoff-deck-client-test-ltd",
    slideChecklist: briefingTopics.map(({ topic }) => ({
      topic,
      included: "Yes",
    })),
    deckReady: "Yes",
    pmSignature: {
      signedBy: "role:PM",
      signedAt: "2027-01-03T09:00:00.000Z",
    },
  })
}

// D4.6 as the PM submitted it: the kick-off set for 5 January 2027 at HQ,
// the invite sent and the room booked.
function stageD46(projectName: string) {
  return payloadOf({
    meetingDate: "2027-01-05",
    meetingTime: "10:00",
    location: "HQ Boardroom",
    script: kickoffScriptFor(projectName),
    inviteSent: "Yes",
    roomBooked: "Yes",
    inviteSentAt: "2027-01-04T09:00:00.000Z",
    inviteSequence: 0,
  })
}

// D4.7 as the PM signed it: both rostered engineers present, the team clear
// on Phase 1.
function stageD47() {
  return payloadOf({
    actualDate: "2027-01-05",
    startEndTime: "10:00 to 10:40",
    attendance: [
      { sn: "2.1", present: "Yes" },
      { sn: "2.2", present: "Yes" },
    ],
    teamClear: "Yes",
    pmSignature: {
      signedBy: "role:PM",
      signedAt: "2027-01-05T12:00:00.000Z",
    },
  })
}

// D4.8 as the PM signed it: the three phases from D4.1's start date, the
// baseline matching the contract.
function stageD48() {
  return payloadOf({
    phases: [
      {
        phase: "Phase 1: Conceptual Design & CAD",
        startDate: "2026-12-21",
        endDate: "2027-01-15",
        workingDays: 20,
      },
      {
        phase: "Phase 2: Client Review & Iteration",
        startDate: "2027-01-18",
        endDate: "2027-01-29",
        workingDays: 10,
      },
      {
        phase: "Phase 3: Prototype Fabrication",
        startDate: "2027-02-01",
        endDate: "2027-02-26",
        workingDays: 20,
      },
    ],
    matchesContract: "Yes",
    pmSignature: {
      signedBy: "role:PM",
      signedAt: "2027-01-06T12:00:00.000Z",
    },
  })
}

// P1.1 as the HE approved it: the brief of the rice mill, signed by the
// LE, the PM and the HE in turn.
function stageP11() {
  const signed = (role: string, signedAt: string) => ({
    signedBy: `role:${role}`,
    signedAt,
  })

  return payloadOf({
    problemStatement: "Paddy is hulled by hand, slowly and with stones left in",
    primaryObjective: "Mill 1 tonne of paddy an hour, free of stones",
    systemDescription: "A huller, a destoner and a polisher on one frame",
    stakeholders: [
      {
        stakeholder: "User",
        roleInterest: "Runs the mill",
        needs: "Easy to feed",
      },
      {
        stakeholder: "Client",
        roleInterest: "Owns the mill",
        needs: "Clean rice",
      },
    ],
    assumptions: [
      { assumption: "Mains power is steady", impactIfWrong: "A generator" },
    ],
    preparedName: "Kojo Antwi",
    preparedSignature: signed("LE", "2027-01-11T10:00:00.000Z"),
    preparedDate: "2027-01-11",
    reviewedName: "Ama Owusu",
    reviewedSignature: signed("PM", "2027-01-12T10:00:00.000Z"),
    reviewedDate: "2027-01-12",
    approvedName: "Kwesi Appiah",
    approvedSignature: signed("HE", "2027-01-13T10:00:00.000Z"),
    approvedDate: "2027-01-13",
  })
}

// P1.2 as the HE approved it: the rice mill's ten life phases and the
// Recycling phase the LE added, each with its own analysis.
function stageP12() {
  const phases: [string, string, string, string, string, string, string][] = [
    [
      "Planning & Design",
      "Size the huller to the mill's daily paddy",
      "Engineers sketch the rubber-roll layout",
      "Office, 25 °C",
      "Mill tonnage records",
      "Concept drawings",
      "Over-sized motor",
    ],
    [
      "Material Sourcing",
      "Buy rubber rolls, steel sheet and the motor",
      "Supplier quotes compared",
      "Accra and Tema markets",
      "Purchase orders",
      "Delivered parts",
      "Rolls out of stock",
    ],
    [
      "Manufacturing/Fabrication",
      "Cut, bend and weld the hopper and frame",
      "Welder works the sheet to drawing",
      "Workshop, 35 °C, sparks",
      "2 mm sheet, angle iron",
      "Welded frame",
      "Distorted welds",
    ],
    [
      "Assembly",
      "Fit the rolls, motor and husk fan to the frame",
      "Two fitters bolt it up",
      "Workshop floor",
      "Frame, rolls, motor",
      "Complete huller",
      "Rolls out of parallel",
    ],
    [
      "Transportation",
      "Truck the huller to the mill",
      "Loaded with a forklift",
      "Rough roads, dust",
      "Crated huller",
      "Huller on site",
      "Damage in transit",
    ],
    [
      "Installation",
      "Bolt it down and connect power",
      "Electrician wires the motor",
      "Mill shed, 35 °C",
      "Anchor bolts, cable",
      "Running huller",
      "Wrong motor rotation",
    ],
    [
      "Operation/Use",
      "Hull paddy into brown rice",
      "Operator feeds the hopper",
      "Dusty, 35 °C, humid",
      "Paddy",
      "Brown rice, husk",
      "Broken grain",
    ],
    [
      "Maintenance/Repair",
      "Change worn rolls and belts",
      "Fitter swaps rolls monthly",
      "Mill shed",
      "Spare rolls",
      "Huller back in service",
      "Downtime in harvest",
    ],
    [
      "Failure Mode",
      "Motor stalls on wet paddy",
      "Operator stops the feed",
      "Rainy season, damp paddy",
      "Wet paddy",
      "Jammed rolls",
      "Burnt motor windings",
    ],
    [
      "Disposal/End-of-Life",
      "Strip the huller for scrap",
      "Scrap dealer collects the frame",
      "Scrap yard",
      "Old huller",
      "Steel scrap, spent rolls",
      "Rubber dumped",
    ],
    [
      "Recycling",
      "Return steel and rolls for reuse",
      "Rolls go back to the supplier",
      "Supplier yard",
      "Spent rolls, steel",
      "Recycled rubber and steel",
      "No take-back scheme",
    ],
  ]

  const interactions: [string, string, string, string, string][] = [
    [
      "The LE reviews the mill's needs",
      "Rolls sized to the motor",
      "Heat in the workshop",
      "Needs assessment notes",
      "Weekly design review",
    ],
    [
      "The buyer chases suppliers",
      "Roll hardness checked",
      "Imported parts held at the port",
      "Quotes and invoices",
      "Purchase approval",
    ],
    [
      "The welder follows the drawings",
      "Jigs keep the frame square",
      "Welding fumes",
      "Cut list",
      "QA spot checks",
    ],
    [
      "Fitters align the rolls",
      "Belt tension set",
      "Noise in the shop",
      "Assembly checklist",
      "Sign-off by the HE",
    ],
    [
      "The driver secures the crate",
      "Crate protects the hopper",
      "Potholes",
      "Delivery note",
      "Dispatch log",
    ],
    [
      "The electrician wires it",
      "Motor matched to the grid",
      "Uneven floor",
      "Wiring diagram",
      "Handover record",
    ],
    [
      "The operator feeds paddy",
      "The huller drives the polisher",
      "Husk dust",
      "Daily tonnage log",
      "Shift report",
    ],
    [
      "The fitter swaps the rolls",
      "Spare rolls fitted",
      "Grease and dust",
      "Service log",
      "Monthly service plan",
    ],
    [
      "The operator clears the jam",
      "Overload trips the motor",
      "Damp air",
      "Fault report",
      "Repair approval",
    ],
    [
      "The dealer strips the parts",
      "Bolts undone, not cut",
      "Rubber waste",
      "Scrap record",
      "Disposal permit",
    ],
    [
      "The supplier takes rolls back",
      "Rubber reground",
      "Less landfill",
      "Return note",
      "Take-back agreement",
    ],
  ]

  const phaseNames = [...lifePhases, "Recycling"]

  return payloadOf({
    lifePhaseAnalysis: phaseNames.map((lifePhase, index) => {
      const [, activity, interaction, conditions, inputs, outputs, risks] =
        phases[index]!

      return {
        lifePhase,
        activityDescription: activity,
        systemInteraction: interaction,
        conditions,
        inputs,
        outputs,
        risks,
      }
    }),
    interactionAnalysis: phaseNames.map((lifePhase, index) => {
      const [human, technical, environmental, information, management] =
        interactions[index]!

      return {
        lifePhase,
        humanInteraction: human,
        technicalInteraction: technical,
        environmentalInteraction: environmental,
        informationFlow: information,
        managementInteraction: management,
      }
    }),
  })
}

// P1.3 as the HE approved it: one requirement for each of P1.2's
// phases, and a second for Assembly.
function stageP13() {
  const requirements: [string, string, string, string, string, string][] = [
    [
      "Planning & Design",
      "System shall hull 1 tonne of paddy an hour",
      "Functional",
      "F",
      "Matches the mill's daily paddy",
      "Timed run of 1,000 kg in an hour",
    ],
    [
      "Material Sourcing",
      "System shall use parts sold in Ghana",
      "Constraint",
      "S",
      "Spares must be local",
      "Every part on a local supplier's list",
    ],
    [
      "Manufacturing/Fabrication",
      "System shall be made with a welder and a sheet folder",
      "Constraint",
      "F",
      "The workshop has no CNC",
      "Built in the workshop without outside work",
    ],
    [
      "Assembly",
      "System shall be assembled within 10 minutes",
      "Non-Functional",
      "S",
      "Two people set it up on site",
      "Timed assembly under 10 minutes",
    ],
    [
      "Transportation",
      "System shall fit on a 3-tonne truck",
      "Constraint",
      "S",
      "The mill hires small trucks",
      "Crate under 2.2 m wide and 1 t",
    ],
    [
      "Installation",
      "System shall run on the mill's 415 V three-phase supply",
      "Constraint",
      "F",
      "The site has 60 kW of three-phase power",
      "Runs on 415 V for a full shift",
    ],
    [
      "Operation/Use",
      "System shall break under 5% of the grain",
      "Functional",
      "F",
      "Broken rice sells for less",
      "Under 5% broken in a 10 kg sample",
    ],
    [
      "Maintenance/Repair",
      "System shall let one fitter change the rolls in 30 minutes",
      "Non-Functional",
      "S",
      "Downtime costs milling hours",
      "Timed roll change under 30 minutes",
    ],
    [
      "Failure Mode",
      "System shall stop the motor on overload",
      "Safety",
      "F",
      "A jam must not burn the motor",
      "Motor trips within 2 s of a jam",
    ],
    [
      "Disposal/End-of-Life",
      "System shall come apart with hand tools",
      "Non-Functional",
      "W",
      "Scrap dealers have no cutters",
      "Stripped with spanners in an hour",
    ],
    [
      "Recycling",
      "System shall have rolls the supplier takes back",
      "Constraint",
      "W",
      "Keeps rubber out of landfill",
      "Supplier's take-back letter",
    ],
    [
      "Assembly",
      "System shall bolt together without welding on site",
      "Constraint",
      "S",
      "No welder at the mill",
      "Assembled with bolts only",
    ],
  ]

  return payloadOf({
    requirements: requirements.map(
      ([
        phase,
        statement,
        requirementType,
        priority,
        rationale,
        acceptanceCriteria,
      ]) => ({
        lifePhase: phase,
        statement,
        requirementType,
        priority,
        source: phase,
        rationale,
        acceptanceCriteria,
      })
    ),
  })
}

// P1.4 as the HE approved it: one requirement for every system element and
// category row.
function stageP14() {
  const rows: [string, string, string, string, string, string][] = [
    [
      "Paddy of 12–14% moisture",
      "±1%",
      "Actors",
      "Material",
      "Operation/Use",
      "F",
    ],
    [
      "Three-phase grid power",
      "415 V ±10%",
      "Actors",
      "Energy",
      "Installation",
      "F",
    ],
    [
      "Target tonnage set by the miller",
      "Daily figure",
      "Actors",
      "Information",
      "Operation/Use",
      "S",
    ],
    [
      "No pests in the hopper",
      "None seen on inspection",
      "Actors",
      "Environmental",
      "Operation/Use",
      "W",
    ],
    [
      "Brown rice with under 5% broken",
      "<5%",
      "Functional & Performance",
      "Performance",
      "Operation/Use",
      "F",
    ],
    [
      "Husk blown clear of the rice",
      "≥98% removed",
      "Functional & Performance",
      "Functional",
      "Operation/Use",
      "F",
    ],
    [
      "Tonnage shown on a counter",
      "±2%",
      "Functional & Performance",
      "Information",
      "Operation/Use",
      "W",
    ],
    [
      "No grain left for rodents",
      "Hopper empties fully",
      "Functional & Performance",
      "Environmental",
      "Operation/Use",
      "S",
    ],
    [
      "One operator runs it",
      "1 person",
      "Human & Safety",
      "Ergonomic",
      "Operation/Use",
      "F",
    ],
    [
      "Rubber rolls 250 mm wide",
      "±1 mm",
      "Physical & Engineering",
      "Geometry",
      "Manufacturing/Fabrication",
      "F",
    ],
    [
      "Shift log kept by the operator",
      "Every shift",
      "Production & Business",
      "Information",
      "Operation/Use",
      "S",
    ],
    [
      "Owner approves roll changes",
      "Before each change",
      "Production & Business",
      "Economic",
      "Maintenance/Repair",
      "W",
    ],
    [
      "Guards stop hands reaching the rolls",
      "No gap over 8 mm",
      "Human & Safety",
      "Safety",
      "Operation/Use",
      "F",
    ],
    [
      "The huller shall take 1 tonne of paddy an hour",
      "900–1,100 kg/h",
      "Functional & Performance",
      "Performance",
      "Operation/Use",
      "F",
    ],
    [
      "Frame carries 300 kg without bending",
      "≤2 mm deflection",
      "Physical & Engineering",
      "Structural",
      "Operation/Use",
      "F",
    ],
    [
      "Built for under GHS 25,000",
      "≤GHS 25,000",
      "Production & Business",
      "Economic",
      "Planning & Design",
      "S",
    ],
    [
      "Fits a 3 × 4 m mill shed",
      "≤2.2 × 1.2 m",
      "External Context",
      "Geometry",
      "Installation",
      "S",
    ],
  ]

  const places = systemCategories.flatMap(([systemElement, categories]) =>
    categories.map((category) => ({ systemElement, category }))
  )

  return payloadOf({
    requirements: places.map((place, index) => {
      const [
        statement,
        tolerance,
        requirementType,
        propertyClass,
        lifePhase,
        priority,
      ] = rows[index]!

      return {
        ...place,
        statement,
        tolerance,
        requirementType,
        propertyClass,
        lifePhase,
        priority,
      }
    }),
  })
}

// P1.5 as the HE approved it: one requirement for every category and
// sub-context row.
function stageP15() {
  const rows: [string, string, string, string, string, string][] = [
    [
      "The huller shall work in husk dust",
      "Sealed bearings",
      "Site visit",
      "Environmental",
      "Operation/Use",
      "F",
    ],
    [
      "The huller shall run at 40 °C and 90% humidity",
      "Up to 40 °C, 90% RH",
      "Ghana Meteorological Agency",
      "Environmental",
      "Operation/Use",
      "F",
    ],
    [
      "The huller shall stand on an uneven earth floor",
      "±20 mm level",
      "Site visit",
      "Environmental",
      "Installation",
      "S",
    ],
    [
      "The huller shall run on the mill's three-phase supply",
      "415 V AC, 50 Hz, up to 60 kW",
      "Ghana Grid Code",
      "Environmental",
      "Installation",
      "F",
    ],
    [
      "The huller shall look like the mill's other machines",
      "Painted green",
      "Owner interview",
      "Cultural",
      "Operation/Use",
      "W",
    ],
    [
      "The huller shall guard every moving part and keep noise under 85 dB(A)",
      "No gap over 8 mm, ≤85 dB(A)",
      "Factories, Offices and Shops Act",
      "Safety",
      "Operation/Use",
      "F",
    ],
    [
      "The huller shall meet the rice milling standard",
      "GS 1186",
      "Ghana Standards Authority",
      "Reliability",
      "Operation/Use",
      "S",
    ],
    [
      "The huller shall be registered with the district",
      "One permit",
      "District Assembly bylaws",
      "Political",
      "Installation",
      "S",
    ],
    [
      "The huller shall be run by women as well as men",
      "Feed height ≤1.1 m",
      "Owner interview",
      "Cultural",
      "Operation/Use",
      "S",
    ],
    [
      "The huller shall cost under a local import",
      "≤GHS 25,000",
      "Market survey",
      "Economic",
      "Planning & Design",
      "S",
    ],
    [
      "The huller shall use steel sold in Accra",
      "Local stock only",
      "Supplier list",
      "Manufacturability",
      "Material Sourcing",
      "F",
    ],
  ]

  const places = constraintContexts.flatMap(([category, subContexts]) =>
    subContexts.map((subContext) => ({ category, subContext }))
  )

  return payloadOf({
    requirements: places.map((place, index) => {
      const [statement, tolerance, source, propertyClass, lifePhase, priority] =
        rows[index]!

      return {
        ...place,
        statement,
        tolerance,
        source,
        propertyClass,
        lifePhase,
        priority,
      }
    }),
  })
}

// P1.6 as the LE submitted it: every specification row filled, each traced
// to the requirement it comes from.
function stageP16() {
  const rows: [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ][] = [
    [
      "Hulls 1 tonne of paddy an hour",
      "900–1,100",
      "kg/h",
      "Timed batch weighing",
      "LP-001",
      "Process",
      "Performance",
      "F",
    ],
    [
      "Breaks under 5% of the grain",
      "<5",
      "%",
      "Count broken grains in 10 kg",
      "LP-007",
      "Output",
      "Performance",
      "F",
    ],
    [
      "Removes the husk from the rice",
      "≥98",
      "%",
      "Weigh husk left in a sample",
      "SR-006",
      "Process",
      "Functional",
      "F",
    ],
    [
      "Runs one full shift",
      "8",
      "h",
      "Shift run test",
      "LP-006",
      "Process",
      "Reliability",
      "S",
    ],
    [
      "Roll gap set for the paddy",
      "0.6–1.2",
      "mm",
      "Feeler gauge",
      "SR-010",
      "Process",
      "Geometry",
      "F",
    ],
    [
      "Rolls turn at different speeds",
      "1.3 : 1",
      "ratio",
      "Tachometer on each roll",
      "SR-005",
      "Process",
      "Functional",
      "F",
    ],
    [
      "Husk fan clears the husk",
      "≥4",
      "m/s",
      "Anemometer at the outlet",
      "SR-006",
      "Output",
      "Functional",
      "S",
    ],
    [
      "Hopper holds a bag of paddy",
      "50",
      "kg",
      "Fill and weigh",
      "SR-014",
      "Input",
      "Geometry",
      "S",
    ],
    [
      "Motor power",
      "11",
      "kW",
      "Motor nameplate",
      "ER-004",
      "Process",
      "Energy",
      "F",
    ],
    [
      "Frame deflection under load",
      "≤2",
      "mm",
      "Dial gauge under 300 kg",
      "SR-015",
      "Process",
      "Structural",
      "F",
    ],
    [
      "Machine mass",
      "≤350",
      "kg",
      "Weighbridge",
      "LP-005",
      "Process",
      "Geometry",
      "S",
    ],
    [
      "Noise at the operator",
      "≤85",
      "dB(A)",
      "Sound meter at 1 m",
      "ER-006",
      "Operator",
      "Safety",
      "S",
    ],
    [
      "Feed height",
      "≤1.1",
      "m",
      "Tape measure",
      "ER-009",
      "Operator",
      "Ergonomic",
      "S",
    ],
    [
      "Guard gap",
      "≤8",
      "mm",
      "Gauge probe",
      "SR-013",
      "Operator",
      "Safety",
      "F",
    ],
    [
      "Stops on overload",
      "≤2",
      "s",
      "Jam test with a stopwatch",
      "LP-009",
      "Process",
      "Safety",
      "F",
    ],
    [
      "Rolls changed by one fitter",
      "≤30",
      "min",
      "Timed roll change",
      "LP-008",
      "Operator",
      "Reliability",
      "S",
    ],
    [
      "Made from local steel",
      "100",
      "%",
      "Check purchase orders",
      "ER-011",
      "Input",
      "Manufacturability",
      "F",
    ],
    [
      "Welded in the workshop",
      "0",
      "outside jobs",
      "Job card review",
      "LP-003",
      "Process",
      "Manufacturability",
      "F",
    ],
    [
      "Cost to build",
      "≤25,000",
      "GHS",
      "Bill of materials",
      "SR-016",
      "Process",
      "Economic",
      "S",
    ],
    [
      "Parts bolt together on site",
      "0",
      "welds on site",
      "Site assembly check",
      "LP-012",
      "Process",
      "Manufacturability",
      "S",
    ],
    [
      "Crate width",
      "≤2.2",
      "m",
      "Tape measure",
      "LP-005",
      "Output",
      "Geometry",
      "S",
    ],
    [
      "Crate mass",
      "≤1,000",
      "kg",
      "Weighbridge",
      "LP-005",
      "Output",
      "Geometry",
      "S",
    ],
    [
      "Lifting points for a forklift",
      "4",
      "points",
      "Visual check",
      "LP-005",
      "Output",
      "Ergonomic",
      "W",
    ],
    [
      "Packed against dust and rain",
      "IP54 crate",
      "rating",
      "Spray test",
      "ER-002",
      "Output",
      "Environmental",
      "W",
    ],
    [
      "Strips with hand tools",
      "≤1",
      "h",
      "Timed strip-down",
      "LP-010",
      "Process",
      "Environmental",
      "W",
    ],
    [
      "Rolls returned to the supplier",
      "100",
      "%",
      "Take-back receipts",
      "LP-011",
      "Output",
      "Environmental",
      "W",
    ],
  ]

  const places = specificationCategories.flatMap(([category, count]) =>
    Array.from({ length: count }, () => category)
  )

  return payloadOf({
    specifications: places.map((category, index) => {
      const [
        statement,
        target,
        unit,
        measurementMethod,
        sourceRequirement,
        systemElement,
        propertyClass,
        priority,
      ] = rows[index]!

      return {
        category,
        statement,
        target,
        unit,
        measurementMethod,
        sourceRequirement,
        systemElement,
        propertyClass,
        priority,
      }
    }),
  })
}

// P2.1 as the HE locked it: every P2 step Complete and every review area
// approved.
function stageP21() {
  return payloadOf({
    planSteps: planSteps.map((step) => ({
      processCode: step[0]!,
      processStep: step[1]!,
      description: step[2]!,
      keyOutput: step[3]!,
      responsible: step[4]!,
      approval: step[5]!,
      status: "Complete",
    })),
    reviewSummary: reviewAreas.map((reviewArea, index) => ({
      reviewArea,
      keyFindings: [
        "Rubber-roll hulling suits the mill's paddy",
        "Workshop can build it with its own tools",
        "Twelve weeks fits before the harvest",
        "Within the GHS 25,000 budget",
        "One LE and one AE cover the work",
        "Roll supply is the main risk, with a second supplier named",
      ][index],
      decision: "Approved",
    })),
    overallDecision: "Approved",
  })
}

// P2.2 as the HE locked it: every phase dated and owned, two tasks, and
// someone responsible for every checkpoint.
function stageP22() {
  const owner = staffWith("LE").name

  return payloadOf({
    projectObjective: "Design a rice huller for a small rice mill",
    scopeDefinition: "From the design brief to a validated prototype",
    keyDeliverables: "Concept, CAD model, drawings and a tested prototype",
    successCriteria:
      "Hulls 1 tonne of paddy an hour with under 5% broken grain",
    phasePlan: designPhases.map((phase, index) => ({
      phase,
      startDate: `2027-0${index + 1}-04`,
      endDate: `2027-0${index + 1}-22`,
      owner,
      status: index === 0 ? "Completed" : "Not Started",
    })),
    tasks: [
      {
        taskName: "Write the design brief",
        linkedTool: "CATK1",
        startDate: "2027-01-04",
        endDate: "2027-01-22",
        owner,
        dependency: "None",
        status: "Completed",
      },
      {
        taskName: "Draw the transformation process",
        linkedTool: "CATK2",
        startDate: "2027-02-04",
        endDate: "2027-02-22",
        owner,
        dependency: "Task 1",
        status: "Pending",
      },
    ],
    milestones: milestones.map(([milestone, linkedGate]) => ({
      milestone,
      linkedGate,
    })),
    resources: resourceTypes.map((resourceType) => ({ resourceType })),
    performance: metrics.map((metric) => ({ metric })),
    communication: meetingTypes.map((meetingType) => ({ meetingType })),
    controlCheckpoints: controlPoints.map(([controlPoint, requirement]) => ({
      controlPoint,
      requirement,
      responsible: owner,
    })),
  })
}

// P3a.1 as the LE submitted it, from the executed project sample: fresh
// meat and electricity sliced into meat, with its operators.
function stageP3a1() {
  return payloadOf({
    operators: [
      {
        humanSystem: "Butcher",
        technicalSystem: "Worktable",
        environment: "Butchery",
        informationSystem: "Slice thickness",
        managementSystem: "Shop manager",
      },
      {
        humanSystem: "Cleaner",
        technicalSystem: "Freezer",
        environment: "Room temperature",
        informationSystem: "Food safety rules",
      },
      { technicalSystem: "Knife sharpener" },
      {},
    ],
    transformationProcess: "Transform Fresh Meat into slices of Meat",
    inputOperands: [
      { type: "M", operand: "Fresh Meat" },
      { type: "E", operand: "Electricity" },
    ],
    outputOperands: [{ operand: "Sliced Meat", type: "M" }],
    notes: [
      {
        noteTitle: "Hygiene",
        noteDescription:
          "Every surface the meat touches comes apart for washing.",
      },
    ],
  })
}

// P3a.2 as the LE submitted it, from the executed project sample: the meat
// slicer's seven operation stages, each leading to the next.
function stageP3a2() {
  const stages: [string, string, string, string, string][] = [
    [
      "Load Meat",
      "HuS",
      "Place the meat on the carriage",
      "Gravity feed",
      "The meat sits on the carriage, against the guide",
    ],
    [
      "Set Slice Thickness",
      "HuS, IS",
      "Turn the thickness knob to the slice wanted",
      "Graduated gauge plate",
      "The gauge plate stands at the slice thickness wanted",
    ],
    [
      "Start Machine",
      "HuS, TS",
      "Press the start button",
      "Electric motor drive",
      "The blade spins up to cutting speed",
    ],
    [
      "Feed Meat",
      "TS",
      "Push the carriage towards the blade",
      "Linear slide",
      "The meat moves up to the blade",
    ],
    [
      "Slice Meat",
      "TS",
      "The blade cuts the meat",
      "Shearing, rotary cutting",
      "The fresh meat becomes slices of the set thickness",
    ],
    [
      "Collect Slices",
      "HuS, Env",
      "Take the slices off the tray",
      "Gravity discharge",
      "The slices are stacked, ready to pack",
    ],
    [
      "Stop Machine",
      "HuS, TS",
      "Press the stop button and unplug",
      "Circuit breaking",
      "The leftover meat is safe to remove",
    ],
  ]

  return payloadOf({
    operations: stages.map(
      ([stage, operators, action, principles, effects], index) => ({
        stage,
        upstream: index === 0 ? "-" : String(index),
        downstream: index === stages.length - 1 ? "-" : String(index + 2),
        operators,
        action,
        principles,
        effects,
      })
    ),
  })
}

// The seeded P3a.3 drawing's two files, the sample's meat slicer process
// drawn on the canvas, kept with the app (public/seed-files) so the seed
// never reaches the storage.
export type SeedFile = {
  id: string
  key: string
  name: string
  contentType: string
  size: number
}

// A sample picture's two files, as public/seed-files holds them: its
// Excalidraw scene and its PNG (drawn by scripts/db/seed-drawings.ts). Every
// project shares the same files; ownFiles gives each project its own file
// rows for them, since a file belongs to one project.
function picture(name: string): [SeedFile, SeedFile] {
  const file = (extension: "json" | "png"): SeedFile => ({
    id: idFrom(`seed-picture:${name}.${extension}`),
    key: `${name}.${extension}`,
    name: `${name}.${extension === "json" ? "excalidraw.json" : "png"}`,
    contentType: extension === "json" ? "application/json" : "image/png",
    size: statSync(path.join(seedFolder, `${name}.${extension}`)).size,
  })

  return [file("json"), file("png")]
}

const seedFolder = path.join(process.cwd(), "public", "seed-files")

// A sample photo, as public/seed-files holds it: one PNG or JPG, such as
// D6.5.2a's component pictures.
function photo(file: string): SeedFile {
  return {
    id: idFrom(`seed-photo:${file}`),
    key: file,
    name: file,
    contentType: file.endsWith(".pdf")
      ? "application/pdf"
      : file.endsWith(".jpg")
        ? "image/jpeg"
        : file.endsWith(".tiff")
          ? "image/tiff"
          : "image/png",
    size: statSync(path.join(seedFolder, file)).size,
  }
}

// A UUID worked out from `text`, the same on every run.
function idFrom(text: string) {
  const hex = createHash("sha256").update(text).digest("hex")

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-")
}

// The sample pictures, one for each thing drawn.
const technicalDiagram = picture("p3a3-technical-diagram")

const functionStructure = picture("p3b3-function-structure")

const topologyPicture = picture("p4-4a-topology")

const iconicPicture = picture("p4-4b-iconic-topology")

const organStructurePicture = picture("p4-5a-organ-structure")

// The pictures of FID 2's five options on the project whose P4.1a is
// submitted, each its own copy of the sample diagram picture.
const optionPictures = ["a", "b", "c", "d", "e"].map((letter) =>
  picture(`p4-1a-slice-thickness-${letter}`)
)

// The pictures of EFID 1's three options on the project whose P4.1b is
// submitted, each its own copy of the sample diagram picture.
const evokedOptionPictures = [
  "spiked-carriage",
  "spring-clamp",
  "gravity-feed-tray",
].map((name) => picture(`p4-1b-${name}`))

// The pictures P4.2b's projects hold, each project its own copies: P4.1b's
// three EFID 1 options, P4.2a's Concept A-C pictures of FID 2 and, where
// P4.2b is submitted, its Concept A-C pictures of EFID 1.
// The projects past P5a.1, test and submitted, from P5a.2 to P6.2: every
// P4 tool is locked on them, as on P5a.1's.
const lateDesignProjects = [
  ...[
    "P5a.2",
    "P5a.3",
    "P5a.4",
    "P5a.5",
    "P5b.1",
    "P5b.2",
    "P6.1",
    "P6.2",
    "D6.5.1",
    "D6.5.2a",
    "D6.5.2",
    "D6.5.3",
    "D6.5.4",
    "D6.1",
    "D6.2",
    "D6.3",
    "D6.4",
    "D6.5",
    "D6.6",
    "D6.7",
    "D6.8",
    "D6.9",
    "D6.10",
    "D6.11",
    "D7.1",
    "D7.2",
    "D7.3",
    "D7.4",
    "D7.5",
    "D7.6",
    "D7.7",
    "D8.2",
    "D8.3",
    "D8.1",
    "D8.4",
    "D8.5",
    "D8.6",
    "D9.1",
    "D9.2",
    "D9.3",
    "D9.4",
    "D9.5",
    "D9.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
    "D10.3",
    "D10.4",
    "D10.5",
    "D11.1",
    "D10.6",
    "D11.2",
    "D11.3",
    "D11.4",
    "D11.5",
    "D12.1",
    "D12.2",
    "D12.3",
    // RND.D1.1 opens once D6.5.2 locks, so its project is as D6.5.3's,
    // RND.D1.2's has RND.D1.1 locked too, and RND.D1.3's RND.D1.2 as well.
    "RND.D1.1",
    "RND.D1.2",
    "RND.D1.3",
  ].map((toolId) => testProjectName("Tier_1", toolId)),
  DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT,
  CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT,
  PRELIMINARY_LAYOUT_SUBMITTED_PROJECT,
  DEFINITIVE_LAYOUT_SUBMITTED_PROJECT,
  PART_SPECIFICATION_SUBMITTED_PROJECT,
  CAD_PART_LIST_SUBMITTED_PROJECT,
  ASSEMBLY_TREE_SUBMITTED_PROJECT,
  EDDMS_HUB_SUBMITTED_PROJECT,
  STANDARD_COMPONENTS_SUBMITTED_PROJECT,
  MASTER_MODEL_SUBMITTED_PROJECT,
  DRAFTING_EXECUTION_SUBMITTED_PROJECT,
  FINAL_QA_SUBMITTED_PROJECT,
  RENDER_MANIFEST_SUBMITTED_PROJECT,
  DELIVERY_SENT_PROJECT,
  PRESENTATION_SENT_PROJECT,
  MINUTES_SIGNED_PROJECT,
  FEEDBACK_SIGNED_PROJECT,
  REVISION_LOG_SIGNED_PROJECT,
  SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
  REVISION_TICKETS_SIGNED_PROJECT,
  REVISED_TDP_SIGNED_PROJECT,
  REVISION_QA_SENT_BACK_PROJECT,
  REVISION_QA_SUBMITTED_PROJECT,
  ACCEPTANCE_SENT_PROJECT,
  ACCEPTANCE_REVISIONS_PROJECT,
  PHASE_CLOSED_PROJECT,
  BOM_SUBMITTED_PROJECT,
  PROCUREMENT_SUBMITTED_PROJECT,
  RFQS_SIGNED_PROJECT,
  VENDOR_SELECTION_SUBMITTED_PROJECT,
  PURCHASE_ORDER_SUBMITTED_PROJECT,
  PURCHASE_ORDER_SIGNED_PROJECT,
  INSPECTION_SUBMITTED_PROJECT,
  INSPECTION_FOLLOW_UP_PROJECT,
  LEDGER_SUBMITTED_PROJECT,
  SHIFT_CHECKED_PROJECT,
  BRIEFING_SIGNING_PROJECT,
  WORK_ORDER_SUBMITTED_PROJECT,
  BATCH_HELD_PROJECT,
  TRAVELER_SUBMITTED_PROJECT,
  INSPECTIONS_PROJECT,
  COMPLETION_READY_PROJECT,
  COMPLETION_SUBMITTED_PROJECT,
  QA_PREP_PROJECT,
  QA_LOCKED_PROJECT,
  VISUAL_FAILED_PROJECT,
  VISUAL_PASSED_PROJECT,
  AUDIT_SUBMITTED_PROJECT,
  AUDIT_PASSED_PROJECT,
  LOAD_FAILED_PROJECT,
  NCR_SUBMITTED_PROJECT,
  NCR_DECIDED_PROJECT,
  REWORK_SUBMITTED_PROJECT,
  REWORK_TAGGED_PROJECT,
  REWORK_APPROVED_PROJECT,
  RELEASE_READY_PROJECT,
  RELEASE_OPEN_PROJECT,
  RELEASE_SUBMITTED_PROJECT,
  RELEASE_LE_SIGNED_PROJECT,
  DELIVERY_SUBMITTED_PROJECT,
  DELIVERY_CLEARED_PROJECT,
  AS_BUILT_SUBMITTED_PROJECT,
  AUTHORING_OPEN_PROJECT,
  AUTHORING_SUBMITTED_PROJECT,
  PACKAGE_OPEN_PROJECT,
  PACKAGE_SUBMITTED_PROJECT,
  VAULT_OPEN_PROJECT,
  VAULT_SUBMITTED_PROJECT,
  LESSONS_OPEN_PROJECT,
  LESSONS_SUBMITTED_PROJECT,
  WAYBILL_OPEN_PROJECT,
  WAYBILL_SIGNED_PROJECT,
  TRANSIT_OPEN_PROJECT,
  TRANSIT_SUBMITTED_PROJECT,
  ACCEPTANCE_OPEN_PROJECT,
  ACCEPTANCE_SUBMITTED_PROJECT,
  CERTIFICATE_OPEN_PROJECT,
  CERTIFICATE_CLIENT_PROJECT,
  CERTIFICATE_HE_PROJECT,
  BILLING_OPEN_PROJECT,
  BILLING_SUBMITTED_PROJECT,
  LATE_DELIVERY_PROJECT,
  BILLED_PROJECT,
  TRAINING_OPEN_PROJECT,
  TRAINING_SUBMITTED_PROJECT,
  COMPETENCY_PROJECT,
  SUPPORT_OPEN_PROJECT,
  SUPPORT_FINAL_PROJECT,
  HANDOVER_OPEN_PROJECT,
  HANDOVER_SUBMITTED_PROJECT,
  HANDED_OVER_PROJECT,
  HANDED_OVER_EARLIER_PROJECT,
]

// The pictures a project's P4.1b options, P4.2a concepts and P4.2b
// synthesis hold.
type ConceptPictures = {
  evoked: [SeedFile, SeedFile][]
  concepts: [SeedFile, SeedFile][]
  synthesis: [SeedFile, SeedFile][]
}

// P4.2b's concept pictures of EFID 1, copied from the P4.1b options picked:
// 1A Spiked carriage, 1B Spring clamp, 1A Spiked carriage.
const synthesisPictures = [0, 1, 0].map((index) => evokedOptionPictures[index]!)

const evokedConceptPictures = new Map<string, ConceptPictures>([
  [
    testProjectName("Tier_1", "P4.2b"),
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  [
    EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: synthesisPictures,
    },
  ],
  // P4.3's projects, where P4.2b is locked: its cells hold their picks.
  [
    testProjectName("Tier_1", "P4.3"),
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  [
    BELIEVE_SUBMITTED_PROJECT,
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  // P4.4a's projects, where P4.3 is locked too.
  [
    testProjectName("Tier_1", "P4.4a"),
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  [
    TOPOLOGY_SUBMITTED_PROJECT,
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  [
    TOPOLOGY_SKIPPED_PROJECT,
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  // P4.4b's projects, where P4.4a is locked too.
  [
    testProjectName("Tier_1", "P4.4b"),
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  [
    ICONIC_SUBMITTED_PROJECT,
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  // P4.5a's projects, where P4.4a and P4.4b are locked too.
  [
    testProjectName("Tier_1", "P4.5a"),
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  [
    ORGAN_STRUCTURE_SUBMITTED_PROJECT,
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  // P4.5b's projects, where P4.5a is locked too.
  [
    testProjectName("Tier_1", "P4.5b"),
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  [
    FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT,
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  // P5a.1's projects, where P4.5b is locked too.
  [
    testProjectName("Tier_1", "P5a.1"),
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  [
    CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
    {
      evoked: evokedOptionPictures,
      concepts: optionPictures,
      synthesis: [],
    },
  ],
  ...lateDesignProjects.map((name): [string, ConceptPictures] => [
    name,
    { evoked: evokedOptionPictures, concepts: optionPictures, synthesis: [] },
  ]),
])

// The three canvases P4.5b holds where the LE submitted it, one per
// synthesis.
const finalOrganStructureDrawings = [1, 2, 3].map((variant) =>
  picture(`p4-5b-variant-${variant}`)
)

// The four layout canvases P5a.3 holds where the AE submitted it, one per
// variant: V1 to V4.
const p5a3Drawings = [1, 2, 3, 4].map((variant) =>
  picture(`p5a3-layout-v${variant}`)
)

const p5a4Drawings = [
  "meat-holding-assembly",
  "slice-thickness-adjustment-assembly",
  "safety-assembly",
].map((group) => picture(`p5a4-${group}`))

// The four layout canvases P5a.5 holds where the AE submitted it, one per
// group.
const p5a5Drawings = [
  "meat-holding-assembly",
  "slice-thickness-adjustment-assembly",
  "safety-assembly",
  "frame-assembly",
].map((group) => picture(`p5a5-${group}`))

// The four layout canvases P5b.1 holds where the AE submitted it, one per
// group.
const p5b1Drawings = [
  "meat-holding-assembly",
  "slice-thickness-adjustment-assembly",
  "safety-assembly",
  "frame-assembly",
].map((group) => picture(`p5b1-${group}`))

const p5b2Drawings = ["base-frame", "worktable", "guide-rails"].map((part) =>
  picture(`p5b2-${part}`)
)

// P3a.3 as the LE submitted it: the drawing of the
// sample's meat slicer, five stages from loading the meat to collecting the
// slices.
function stageP3a3() {
  const [scene, image] = technicalDiagram

  return payloadOf({
    diagram: { scene: `file:${scene.id}`, image: `file:${image.id}` },
  })
}

// P3b.1 as the LE submitted it, from the executed project sample: the meat
// slicer's fourteen functions, each linked to P3a.2's stages, S1 to S7,
// with "Feed Meat", FID 9, evoking "Hold Meat", as the sample's P3b.2 has
// it.
function stageP3b1() {
  const functions: [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string?,
    string?,
  ][] = [
    [
      "Position Meat",
      "Position",
      "mm",
      "±2",
      "S1",
      "Carriage",
      "Holds the meat in line with the blade",
    ],
    [
      "Set Thickness",
      "Slice thickness",
      "mm",
      "0–20",
      "S2",
      "Gauge Plate",
      "Moves out to the slice thickness wanted",
    ],
    [
      "Switch Power",
      "Voltage",
      "V",
      "230",
      "S3",
      "Start Switch",
      "Closes the circuit to the motor",
    ],
    [
      "Convert Electrical Energy",
      "Power",
      "W",
      "220–240",
      "S3",
      "Electric Motor",
      "Converts electricity into rotation",
    ],
    [
      "Transmit Torque",
      "Speed",
      "rpm",
      "Motor Rating",
      "S3, S5",
      "Belt Drive",
      "Carries the motor's rotation to the blade",
    ],
    [
      "Rotate Blade",
      "Speed",
      "rpm",
      "300",
      "S5",
      "Circular Blade",
      "Spins to cut through the meat",
    ],
    [
      "Guard Blade",
      "Exposed edge",
      "mm",
      "0",
      "S5",
      "Blade Guard",
      "Covers the part of the blade not cutting",
    ],
    [
      "Guide Carriage",
      "Straightness",
      "mm",
      "±0.5",
      "S4",
      "Slide Rails",
      "Keep the carriage on a straight path",
    ],
    [
      "Feed Meat",
      "Travel",
      "mm",
      "0–250",
      "S3, S4",
      "Linear Slide",
      "Moves the carriage towards the blade",
      "Hold Meat",
      "Holds meat in place during cutting.",
    ],
    [
      "Slice Meat",
      "Thickness",
      "mm",
      "1–20",
      "S5",
      "Circular Blade",
      "Shears the meat into slices",
    ],
    [
      "Collect Slices",
      "Capacity",
      "kg",
      "2",
      "S6",
      "Slice Tray",
      "Catches the slices as they fall",
    ],
    [
      "Remove Slices",
      "Rate",
      "slices/min",
      "40",
      "S6",
      "Butcher",
      "Takes the slices off the tray",
    ],
    [
      "Stop Machine",
      "Voltage",
      "V",
      "0",
      "S7",
      "Stop Switch",
      "Breaks the circuit to the motor",
    ],
    [
      "Isolate Power",
      "Current",
      "A",
      "0",
      "S7",
      "Butcher",
      "Unplugs the machine from the supply",
    ],
  ]

  return payloadOf({
    functions: functions.map(
      ([
        name,
        parameters,
        units,
        quantities,
        linkedSid,
        operators,
        operatorsDescription,
        evokedFunction = "",
        evokedDescription = "",
      ]) => ({
        name,
        parameters,
        units,
        quantities,
        linkedSid,
        operators,
        operatorsDescription,
        evokedFunction,
        evokedDescription,
      })
    ),
  })
}

// P3b.2 as the LE submitted it, from the executed project sample: "Hold
// Meat", the evoked function P3b.1 names on "Feed Meat", FID 9.
function stageP3b2() {
  return payloadOf({
    evokedFunctions: [
      {
        name: "Hold Meat",
        parameters: "Motion of Meat",
        units: "mm",
        quantities: "±1",
        linkedFid: "9: Feed Meat",
        operators: "Feed Mechanism",
        operatorsDescription: "Holds meat in place during cutting.",
        importantProperties: "",
      },
    ],
  })
}

// P3b.3 as the LE submitted it on the project `name`: a sample drawing.
// The seed reuses the sample diagram picture, in its own copy.
function stageP3b3() {
  const [scene, image] = functionStructure

  return payloadOf({
    diagram: { scene: `file:${scene.id}`, image: `file:${image.id}` },
  })
}

// P4.1a as the AE submitted it, from the executed project sample: one row
// per P3b.1 function, FID 1 by hand, FID 2's five slice thickness options
// each with a picture, FID 3's three ways to start the machine, and one
// option for each other function.
function stageP41a() {
  const functions = z
    .array(z.object({ name: z.string() }))
    .parse(stageP3b1().functions)

  const pictured = (letter: string, index: number): JsonObject => {
    const [scene, image] = optionPictures[index]!

    return {
      name: `Slice Thickness ${letter}`,
      picture: { scene: `file:${scene.id}`, image: `file:${image.id}` },
    }
  }

  return payloadOf({
    matrix: functions.map(({ name }, index): JsonObject => {
      switch (index) {
        case 0: {
          return {
            name,
            options: [{ name: "Hand" }],
            remarks: "Meat loaded in by the operator",
          }
        }

        case 1: {
          return { name, options: ["A", "B", "C", "D", "E"].map(pictured) }
        }

        case 2: {
          return {
            name,
            options: ["A", "B", "C"].map((letter) => ({
              name: `Start Machine ${letter}`,
            })),
          }
        }

        default: {
          return { name, options: [{ name: `${name} A` }] }
        }
      }
    }),
  })
}

// P4.1b as the AE submitted it, from the executed project sample: one row
// per P3b.2 evoked function. The sample has one evoked function, "Hold Meat",
// with three pictured options.
function stageP41b(name = "") {
  const pictures =
    evokedConceptPictures.get(name)?.evoked ?? evokedOptionPictures

  const evoked = z
    .array(z.object({ name: z.string() }))
    .parse(stageP3b2().evokedFunctions)

  const pictured = (name: string, index: number) => {
    const [scene, image] = pictures[index]!

    return {
      name,
      picture: { scene: `file:${scene.id}`, image: `file:${image.id}` },
    }
  }

  return payloadOf({
    matrix: evoked.map(({ name }): JsonObject => ({
      name,
      options: [
        pictured("Spiked carriage", 0),
        pictured("Spring clamp", 1),
        pictured("Gravity feed tray", 2),
      ],
      remarks: "Must keep the meat steady against the blade without slipping.",
    })),
  })
}

function stageP42a(name = "") {
  const pictures = evokedConceptPictures.get(name)?.concepts ?? optionPictures

  const fnNames = z
    .array(z.object({ name: z.string() }))
    .parse(stageP3b1().functions)
    .map((row) => row.name)

  const pic = (index: number) => {
    const [scene, image] = pictures[index] ?? optionPictures[0]!

    return { scene: `file:${scene.id}`, image: `file:${image.id}` }
  }

  const concept = (label: "A" | "B" | "C"): JsonObject => {
    const cells = fnNames.map((name, rowIndex): JsonObject => {
      let pick = `${rowIndex + 1}A ${name} A`

      if (rowIndex === 0) {
        pick = "1A Hand"
      }

      if (rowIndex === 1) {
        pick = `2${label} Slice Thickness ${label}`
      }

      if (rowIndex === 2) {
        pick = `3${label} Start Machine ${label}`
      }

      if (rowIndex === 1) {
        const picture = pic(label === "A" ? 0 : label === "B" ? 1 : 2)

        return {
          pick,
          picture,
          copiedFrom: { pick, scene: picture.scene, image: picture.image },
        }
      }

      if (rowIndex === 2) {
        return { pick }
      }

      if (rowIndex === 0) {
        return { pick }
      }

      return { pick }
    })

    return { cells }
  }

  return payloadOf({
    synthesis: {
      rows: fnNames.map((name) => ({ name })),
      concepts: [concept("A"), concept("B"), concept("C")],
      remarks: fnNames.map((_, index) =>
        index === 1 ? "Thickness options compared across three concepts." : ""
      ),
    },
  })
}

// P4.2b as the AE submitted it: the sample's one evoked function, "Hold
// Meat", picked for each of P4.2a's Concepts A-C from P4.1b's options, each
// with its own copy of the picked option's picture.
function stageP42b(name: string) {
  const evoked = z
    .array(z.object({ name: z.string() }))
    .parse(stageP3b2().evokedFunctions)

  const pictures = evokedConceptPictures.get(name)?.synthesis ?? []

  const picks = ["1A Spiked carriage", "1B Spring clamp", "1A Spiked carriage"]

  return payloadOf({
    synthesis: {
      rows: evoked.map(({ name: row }) => ({ name: row })),
      concepts: picks.map((pick, index): JsonObject => {
        const files = pictures[index]

        if (!files) return { cells: evoked.map(() => ({ pick })) }

        const [scene, image] = files
        const picture = { scene: `file:${scene.id}`, image: `file:${image.id}` }

        return {
          cells: evoked.map(() => ({
            pick,
            picture,
            copiedFrom: { pick, scene: picture.scene, image: picture.image },
          })),
        }
      }),
      remarks: evoked.map(() => "Concept B trades grip for faster loading."),
    },
  })
}

// P4.3 as the AE submitted it, after the executed project sample: Knowledge
// and Confidence for each criterion of P4.2a's Concepts A-C, Concept A
// Selected with the highest Believe score, and the LE responsible for every
// checkpoint.
function stageP43() {
  const owner = staffWith("LE").name

  const scores: [number, number][][] = [
    [
      [0.8, 0.8],
      [0.8, 0.8],
      [0.8, 0.8],
      [0.8, 0.8],
      [0.8, 0.8],
      [0.7, 0.8],
      [0.8, 0.8],
      [0.75, 0.8],
      [0.8, 0.8],
      [0.8, 0.85],
    ],
    [
      [0.8, 0.8],
      [0.8, 0.8],
      [0.8, 0.8],
      [0.75, 0.75],
      [0.75, 0.75],
      [0.7, 0.8],
      [0.8, 0.8],
      [0.7, 0.8],
      [0.7, 0.8],
      [0.8, 0.8],
    ],
    [
      [0.8, 0.8],
      [0.8, 0.8],
      [0.8, 0.8],
      [0.75, 0.75],
      [0.75, 0.7],
      [0.7, 0.7],
      [0.8, 0.8],
      [0.7, 0.8],
      [0.7, 0.8],
      [0.8, 0.8],
    ],
  ]

  const decisions: [string, string][] = [
    [
      "Selected",
      "Achieved the highest Believe Score. Demonstrates the greatest technical feasibility, manufacturability, reliability, and suitability for embodiment design. Recommended for detailed engineering design and CAD development.",
    ],
    [
      "Not Selected",
      "Technically feasible but scored lower than Concept A. May be considered as an alternative design if modifications are required.",
    ],
    [
      "Not Selected",
      "Feasible concept; however, lower confidence in slice thickness performance resulted in the lowest Believe Score. Not recommended for further development.",
    ],
  ]

  return payloadOf({
    evaluation: {
      groups: scores.map((rows, index) => ({
        source: true,
        scores: rows.map(([knowledge, confidence]) => ({
          knowledge,
          confidence,
        })),
        decision: decisions[index]![0],
        remarks: decisions[index]![1],
      })),
    },
    controlCheckpoints: believeCheckpoints.map(
      ([controlPoint, requirement]) => ({
        controlPoint: controlPoint!,
        requirement: requirement!,
        responsible: owner,
      })
    ),
  })
}

// P4.4a as the AE submitted it on `name`: Concept A, the synthesis
// Selected in P4.3, with the topology drawn on the canvas or, on the other
// project, marked Not required with a reason.
function stageP44a(name: string) {
  const [scene, image] = topologyPicture

  return payloadOf({
    synthesis: "Synthesis 1 · Concept A",
    ...(name === TOPOLOGY_SKIPPED_PROJECT
      ? {
          notRequired: true,
          reason:
            "The selected concept keeps the topology of the existing manual slicer, so no new layout is needed.",
        }
      : {
          topology: { scene: `file:${scene.id}`, image: `file:${image.id}` },
        }),
  })
}

// The projects P4.3 is locked on, ready for P4.4a, or past it.
const topologyProjects = [
  testProjectName("Tier_1", "P4.4a"),
  TOPOLOGY_SUBMITTED_PROJECT,
  TOPOLOGY_SKIPPED_PROJECT,
  testProjectName("Tier_1", "P4.4b"),
  ICONIC_SUBMITTED_PROJECT,
  testProjectName("Tier_1", "P5a.1"),
  CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
]

// The projects P4.4a is locked on, drawn, ready for P4.4b.
const iconicProjects = [
  testProjectName("Tier_1", "P4.4b"),
  ICONIC_SUBMITTED_PROJECT,
  testProjectName("Tier_1", "P5a.1"),
  CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
]

// P4.4b as the AE submitted it: the topology redrawn as icons, with the
// sample's key to their letters.
function stageP44b() {
  const [scene, image] = iconicPicture

  return payloadOf({
    concept: "Synthesis 1 · Concept A",
    key: [
      "A = Slice Thickness",
      "B = Switch",
      "C = Feed Blade to Meat",
      "D = Blade",
    ].join("\n"),
    topology: { scene: `file:${scene.id}`, image: `file:${image.id}` },
  })
}

// P4.5a as the AE submitted it: three organs that between them hold every
// one of the slicer's functions, and the organ structure drawn on the
// canvas.
function stageP45a() {
  const [scene, image] = organStructurePicture

  return payloadOf({
    organs: [
      {
        functionGroups: "F1, F2, F8, F9, EF1",
        description:
          "Feeding organ: a spiked carriage holds the meat on a guide rail, and a lead screw moves the gauge plate to set the slice thickness.",
      },
      {
        functionGroups: "F3, F4, F5, F6, F7, F10, F13, F14",
        description:
          "Drive organ: a switch powers the motor, which turns the guarded blade on its shaft to cut the meat, and stops and isolates it when done.",
      },
      {
        functionGroups: "F11, F12",
        description:
          "Collecting organ: a tray under the blade catches the slices for the operator to lift off.",
      },
    ],
    organStructure: { scene: `file:${scene.id}`, image: `file:${image.id}` },
  })
}

// The projects P4.4b is locked on, ready for P4.5a.
const organStructureProjects = [
  testProjectName("Tier_1", "P4.5a"),
  ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  testProjectName("Tier_1", "P4.5b"),
  FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  testProjectName("Tier_1", "P5a.1"),
  CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  ...lateDesignProjects,
]

// The projects P4.5a is locked on, ready for P4.5b.
const finalOrganStructureProjects = [
  testProjectName("Tier_1", "P4.5b"),
  FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  testProjectName("Tier_1", "P5a.1"),
  CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  ...lateDesignProjects,
]

// P4.5b as the LE submitted it: one block per P4.3 synthesis, Synthesis 1
// selected there, each with its canvas and the sample's notes.
function stageP45b() {
  const notes = [
    "The operator selects the required slice thickness by installing a solid wooden spacer block between the guide and the blade. The machine is then started using a toggle switch, which powers the electric motor to rotate the smooth circular blade.",
    "The operator turns a threaded knob that moves the meat guide to the required slice thickness. A push-button switch starts the motor, which drives the serrated blade.",
    "A lever sets the slice thickness on a graduated scale, and a spiked carriage holds the meat and feeds it into the rotating blade.",
  ]

  return payloadOf({
    variants: finalOrganStructureDrawings.map(([scene, image], index) => ({
      synthesis: `Synthesis ${index + 1} · Concept ${"ABC"[index]}`,
      decision: index === 0 ? "Selected" : "",
      orgId: String(index + 1),
      organStructure: { scene: `file:${scene.id}`, image: `file:${image.id}` },
      notes: notes[index]!,
    })),
  })
}

// P5a.1 as the LE submitted it: constructional requirements linked to the
// P3b.1 functions, from the executed project sample.
function stageP5a1() {
  return payloadOf({
    requirements: [
      {
        constructionalGroup: "Meat Holding Assembly",
        requirement:
          "Securely support meat specimens weighing 0.5–5 kg without displacement during slicing.",
        relatedFunctions: "FID1",
        name: "Load meat on system",
      },
      {
        constructionalGroup: "Slice Thickness Adjustment Assembly",
        requirement:
          "Provide adjustable slice thickness settings between 20 mm and 100 mm.",
        relatedFunctions: "FID2",
        name: "Set thickness of Slice",
      },
      {
        constructionalGroup: "Safety Assembly",
        requirement:
          "Prevent direct operator contact with the cutting blade during normal operation.",
        relatedFunctions: "FID3, FID4, FID5",
        name: "Operator Safety",
      },
    ],
  })
}

// P5a.2 as the LE submitted it: P5a.1's rows with category, class,
// tolerance, priority and analysis method filled in.
function stageP5a2() {
  return payloadOf({
    requirements: [
      {
        constructionalGroup: "Meat Holding Assembly",
        requirement:
          "Securely support meat specimens weighing 0.5–5 kg without displacement during slicing.",
        category: "Functional",
        class: "Structural",
        tolerances: "Deflection ≤ 1 mm",
        priority: "F",
        analysisMethod: "Structural analysis (FEA)/Load test",
      },
      {
        constructionalGroup: "Slice Thickness Adjustment Assembly",
        requirement:
          "Provide adjustable slice thickness settings between 20 mm and 100 mm.",
        category: "Functional",
        class: "Performance",
        tolerances: "80 % conversion rate",
        priority: "W",
        analysisMethod: "Electrical testing",
      },
      {
        constructionalGroup: "Safety Assembly",
        requirement:
          "Prevent direct operator contact with the cutting blade during normal operation.",
        category: "Safety",
        class: "Safety",
        tolerances: "No exposed blade contact",
        priority: "F",
        analysisMethod: "Functional test",
      },
    ],
  })
}

// P5a.3 as the AE submitted it: the sample's four layout variants, each with
// its title, the formulas that size it and a canvas.
function stageP5a3() {
  const variants = [
    {
      variantTitle: "Horizontal Bench-Top Layout",
      mathematicalModel: [
        "Blade Speed: N=(2πT/60P)",
        "Cutting Speed: V=πDN/60",
        "Slice Thickness: t=hb (wood block thickness)",
      ].join("\n"),
    },
    {
      variantTitle: "Side-Mounted Motor Layout",
      mathematicalModel: [
        "Speed Ratio: Nb=Nm(Dm/Db)",
        "Cutting Speed: V=πDN/60",
        "Slice Thickness: t=hb",
      ].join("\n"),
    },
    {
      variantTitle: "Direct-Drive Vertical Layout",
      mathematicalModel: [
        "Motor Speed: Nb=Nm",
        "Cutting Speed: V=πDN/60",
        "Slice Thickness: t=hb",
      ].join("\n"),
    },
    {
      variantTitle: "Worm-Gear Bench Layout",
      mathematicalModel: [
        "Worm Ratio: Nw=Nm/GR",
        "Cutting Speed: V=πDN/60",
        "Slice Thickness: t=hb",
      ].join("\n"),
    },
  ]

  return payloadOf({
    variants: p5a3Drawings.map(([scene, image], index) => ({
      ...variants[index]!,
      layoutCanvas: { scene: `file:${scene.id}`, image: `file:${image.id}` },
    })),
  })
}

// P5a.4 as the AE submitted it: one block per P5a.1 group with dimensions and
// a concept canvas.
function stageP5a4() {
  const groups = [
    {
      constructionalGroup: "Meat Holding Assembly",
      dimensions: [
        { dimension: "Carriage travel", functions: "Hold and feed meat" },
        { dimension: "Spike spacing", functions: "Grip meat securely" },
      ],
    },
    {
      constructionalGroup: "Slice Thickness Adjustment Assembly",
      dimensions: [
        { dimension: "Stop range", functions: "Set slice thickness" },
      ],
    },
    {
      constructionalGroup: "Safety Assembly",
      dimensions: [
        { dimension: "Guard clearance", functions: "Protect operator" },
        {
          dimension: "Emergency stop reach",
          functions: "Stop machine quickly",
        },
      ],
    },
  ]

  return payloadOf({
    groups: p5a4Drawings.map(([scene, image], index) => ({
      ...groups[index]!,
      constructionGroupConcept: {
        scene: `file:${scene.id}`,
        image: `file:${image.id}`,
      },
    })),
  })
}

// P5a.5 as the AE submitted it: one preliminary layout per P5a.4 group.
function stageP5a5() {
  const groups = [
    { constructionalGroup: "Meat Holding Assembly" },
    { constructionalGroup: "Slice Thickness Adjustment Assembly" },
    { constructionalGroup: "Safety Assembly" },
    { constructionalGroup: "Frame Assembly" },
  ]

  return payloadOf({
    groups: p5a5Drawings.map(([scene, image], index) => ({
      ...groups[index]!,
      preliminaryLayout: {
        scene: `file:${scene.id}`,
        image: `file:${image.id}`,
      },
    })),
  })
}

// P5b.1 as the AE submitted it: one definitive layout per P5a.5 group.
function stageP5b1() {
  const groups = [
    { constructionalGroup: "Meat Holding Assembly" },
    { constructionalGroup: "Slice Thickness Adjustment Assembly" },
    { constructionalGroup: "Safety Assembly" },
    { constructionalGroup: "Frame Assembly" },
  ]

  return payloadOf({
    groups: p5b1Drawings.map(([scene, image], index) => ({
      ...groups[index]!,
      definitiveConstructionalStructure: {
        scene: `file:${scene.id}`,
        image: `file:${image.id}`,
      },
    })),
  })
}

// P5b.2 as the AE submitted it: three part specification blocks.
function stageP5b2() {
  const parts = [
    {
      material: "Mild Steel Square Hollow Section (SHS), (40 × 40 × 3 mm)",
      materialTreatment:
        "Welded fabrication, ground smooth, anti-corrosion primer, food-grade epoxy paint (non-food-contact surfaces)",
      strengthAnalysisRef:
        "Static Frame Analysis; Deflection Analysis; Buckling Analysis",
      stateOfAssembly:
        "Frame (Welded primary structural assembly supporting all constructional groups)",
      cadFileName: "Base Frame MS-FR-001",
      cadProjectName: "",
      manufacturingNotes:
        "Cut SHS sections to length using a cold saw or abrasive cut-off machine. Weld using MIG welding while maintaining squareness.",
      toleranceNotes: "",
      failureModes: [
        { failureMode: "Frame bending" },
        { failureMode: "Weld cracking" },
        { failureMode: "Corrosion" },
        { failureMode: "Uneven footing" },
      ],
    },
    {
      material: "Stainless Steel Plate (304), 3 mm",
      materialTreatment: "Cut, folded, brushed finish",
      strengthAnalysisRef: "Static load analysis",
      stateOfAssembly: "Worktable (bolted to frame)",
      cadFileName: "Worktable MS-WT-001",
      cadProjectName: "",
      manufacturingNotes: "Cut plate to size and fold edges.",
      toleranceNotes: "",
      failureModes: [
        { failureMode: "Surface corrosion" },
        { failureMode: "Bolt loosening" },
      ],
    },
    {
      material: "Mild Steel Round Bar, 20 mm",
      materialTreatment: "Turned, chrome plated",
      strengthAnalysisRef: "Deflection analysis",
      stateOfAssembly: "Guide rails (mounted to frame)",
      cadFileName: "Guide Rails MS-GR-001",
      cadProjectName: "",
      manufacturingNotes: "Turn to diameter and polish.",
      toleranceNotes: "",
      failureModes: [{ failureMode: "Wear" }, { failureMode: "Misalignment" }],
    },
  ]

  return payloadOf({
    parts: p5b2Drawings.map(([scene, image], index) => ({
      ...parts[index]!,
      partSketch: { scene: `file:${scene.id}`, image: `file:${image.id}` },
    })),
  })
}

// P6.1 as the AE submitted it: 22 parts across the four P5b.1 sub-assemblies.
function stageP61() {
  const parts = [
    ["Base Frame", "Frame Assembly", "Level 0"],
    ["Worktable", "Frame Assembly", "Level 1"],
    ["Guide Rail (2x)", "Slice Thickness Adjustment Assembly", "Level 1"],
    ["Carriage Assembly", "Meat Holding Assembly", "Level 1"],
    ["Spiked Meat Holder", "Meat Holding Assembly", "Level 2"],
    ["Feed Handle", "Meat Holding Assembly", "Level 2"],
    [
      "Thickness Adjustment Knob",
      "Slice Thickness Adjustment Assembly",
      "Level 2",
    ],
    ["Thickness Plate", "Slice Thickness Adjustment Assembly", "Level 2"],
    ["Circular Blade", "Frame Assembly", "Level 1"],
    ["Blade Shaft", "Frame Assembly", "Level 2"],
    ["Drive Pulley", "Frame Assembly", "Level 2"],
    ["Motor Mount", "Frame Assembly", "Level 2"],
    ["Electric Motor", "Frame Assembly", "Level 2"],
    ["Belt Guard", "Safety Assembly", "Level 1"],
    ["Blade Guard", "Safety Assembly", "Level 1"],
    ["Thumb Guard", "Safety Assembly", "Level 2"],
    ["On/Off Switch", "Safety Assembly", "Level 2"],
    ["Emergency Stop", "Safety Assembly", "Level 2"],
    ["Rubber Feet (4x)", "Frame Assembly", "Level 3"],
    ["Fastener Set", "Frame Assembly", "Level 3"],
    ["Bearing Set", "Frame Assembly", "Level 3"],
    ["Nameplate", "Frame Assembly", "Level 4"],
  ].map(([partName, belongingSubAssembly, subAssemblyLevel], index) => ({
    partName,
    belongingSubAssembly,
    subAssemblyLevel,
    revision: index < 3 ? "A" : "",
    comments: index === 0 ? "Primary structure" : "",
  }))

  return payloadOf({ parts })
}
// P6.2 as the AE submitted it: one branch per part from the P6.1 sample.

function stageP62() {
  return payloadOf({
    tree: [
      {
        levelZero: "Meat Slicer",
        levelOne: "Frame Assembly",
        levelTwo: "Base Frame",
      },
      {
        levelZero: "Meat Slicer",
        levelOne: "Frame Assembly",
        levelTwo: "Worktable",
      },
      {
        levelZero: "Meat Slicer",
        levelOne: "Slice Thickness Adjustment Assembly",
        levelTwo: "Guide Rail (2x)",
      },
    ],
    revision: "A",
    changeNotes: "Initial assembly hierarchy.",
  })
}

// D6.5.1 as the PM submitted it, from the WB06 sample: the sheet's title
// block, element types and key layout, with codes and file names for the
// meat slicer's P6.1 parts.
function stageD651() {
  const keyD = [
    ["MS", "100", "A00", "Frame Assembly", "AE"],
    ["MS", "100", "P01", "Base Frame", "AE"],
    ["MS", "100", "P02", "Worktable", "AE"],
    ["MS", "200", "A01", "Slice Thickness Adjustment Assembly", "LD"],
    ["MS", "200", "P03", "Guide Rail", "LD"],
    ["MS", "200", "P04", "Thickness Plate", "LD"],
    ["MS", "300", "A02", "Meat Holding Assembly", "AE"],
    ["MS", "300", "P05", "Spiked Meat Holder", "AE"],
    ["ST", "400", "P06", "Electric Motor", "LD"],
    ["ST", "500", "P07", "Emergency Stop", "LD"],
  ] as const

  return payloadOf({
    subject: "3D Modeling & Manufacturing Documentation",
    author: staffWith("PM").name,
    keywords: "Meat Slicer, Spiked Carriage, Blade, Frame",
    description: "Parametric 3D Modeling and 2D Production Drawing Package",
    engineer: staffWith("AE").name,
    projectCode: "MSL",
    representationDeadline: "2027-01-15",
    presentationDeadline: "2027-01-22",
    sheetMetalDeadline: "2027-01-29",
    placementDeadline: "2027-02-05",
    bomDeadline: "2027-02-12",
    dimensioningDeadline: "2027-02-19",
    notesDeadline: "2027-02-26",
    titleBlock: [
      { variable: "Company Name", value: "IMHOGEN LTD" },
      { variable: "Drawing Format", value: "A3 / A4 Landscape" },
      { variable: "General Tolerances", value: "ISO 2768-mK" },
      { variable: "Projection Method", value: "Third-Angle (ISO 5456-2)" },
      { variable: "Standard Units", value: "Millimeters (mm)" },
      { variable: "Revision Code", value: "00 (Initial Release)" },
    ],
    keyA: [
      {
        code: "MS",
        meaning: "Meat Slicer Baseline",
        reference: `Master frame and slicing system (${staffWith("AE").name})`,
      },
      {
        code: "ST",
        meaning: "Standard Parts Library",
        reference: `Common sourced/purchased hardware (${staffWith("LD").name})`,
      },
    ],
    keyB: [
      {
        code: "100",
        domain: "Primary Structural Frame",
        examples: "Base frame, worktable, motor mount",
      },
      {
        code: "200",
        domain: "Slice Thickness Adjustment",
        examples: "Guide rails, thickness plate, adjustment knob",
      },
      {
        code: "300",
        domain: "Meat Holding & Feed",
        examples: "Carriage, spiked holder, feed handle",
      },
      {
        code: "400",
        domain: "Drive & Blade",
        examples: "Motor, blade shaft, drive pulley, circular blade",
      },
      {
        code: "500",
        domain: "Safety & Controls",
        examples: "Blade guard, thumb guard, switches, emergency stop",
      },
    ],
    keyC: [
      {
        prefix: "A",
        asset: "Assembly or Sub-Assembly",
        template: ".iam (Standard or Weldment environment)",
      },
      {
        prefix: "P",
        asset: "Individual Fabricated or Sourced Part",
        template: ".ipt (Standard solid or Sheet Metal environment)",
      },
    ],
    keyD: keyD.map(([variant, subsystem, element, name, modeler]) => ({
      variant,
      subsystem,
      element,
      name,
      modeler: staffWith(modeler).name,
    })),
  })
}

// D6.5.2a's component pictures, one per row of its sample; the bearing's
// is a JPG.
// The PDFs D10.3's AE uploads: the as-built drawings and both manuals.
const packageFiles = [
  "d10-3-as-built-ga.pdf",
  "d10-3-user-manual.pdf",
  "d10-3-maintenance-guide.pdf",
].map(photo)

const componentPhotos = [
  "d6-5-2a-hex-bolt.png",
  "d6-5-2a-bearing.jpg",
  "d6-5-2a-angle-iron.png",
  "d6-5-2a-castor.png",
].map(photo)

// D6.5.2a as the LE submitted it: the bought-in parts of the meat slicer,
// each with its picture.
function stageD652a() {
  const [bolt, bearing, angle, castor] = componentPhotos

  return payloadOf({
    components: [
      {
        category: "Fasteners",
        subcategory: "Bolts",
        partName: "Hex bolt",
        specification: "ISO 4017, grade 8.8",
        sizes: "M8, M10, M12",
        image: `file:${bolt!.id}`,
        modelAvailable: "Yes",
        notes: "Frame and motor mount fixings",
      },
      {
        category: "Bearings",
        subcategory: "Ball bearings",
        partName: "Deep groove bearing",
        specification: "SKF 6204",
        sizes: "20 mm bore",
        image: `file:${bearing!.id}`,
        modelAvailable: "No",
        notes: "Blade shaft; download the model from SKF",
      },
      {
        category: "Structural sections",
        subcategory: "Angle iron",
        partName: "Equal angle",
        specification: "ISO 657-1 L25x25x3",
        sizes: "25 x 25 x 3 mm",
        image: `file:${angle!.id}`,
        modelAvailable: "Yes",
      },
      {
        category: "Wheels",
        subcategory: "Castors",
        partName: "Swivel castor with brake",
        specification: "PU tread, plate mount",
        sizes: "75 mm",
        image: `file:${castor!.id}`,
        modelAvailable: "No",
      },
    ],
  })
}

// D6.5.2 as the LE submitted it: P6.2's meat slicer tree, each sub-assembly
// and part with the part number its D6.5.1 file name gives it.
function stageD652() {
  const items = [
    [
      "Sub-Assembly",
      ["Frame Assembly"],
      "MSL-MS-100-A00",
      "Frame Assembly Weldment",
      "Welded Assembly",
    ],
    [
      "Part",
      ["Frame Assembly", "Base Frame"],
      "MSL-MS-100-P01",
      "Base Frame",
      "S235JR Steel (4mm)",
    ],
    [
      "Part",
      ["Frame Assembly", "Worktable"],
      "MSL-MS-100-P02",
      "Worktable",
      "AISI 304 Stainless (2mm)",
    ],
    [
      "Sub-Assembly",
      ["Slice Thickness Adjustment Assembly"],
      "MSL-MS-200-A01",
      "Slice Thickness Adjustment",
      "Assembly",
    ],
    [
      "Part",
      ["Slice Thickness Adjustment Assembly", "Guide Rail (2x)"],
      "MSL-MS-200-P03",
      "Guide Rail",
      "AISI 304 Stainless Bar",
    ],
  ] as const

  return payloadOf({
    items: items.map(([category, path, partNumber, description, material]) => ({
      hierarchyLevel: `Level ${path.length}`,
      categoryType: category,
      ...Object.fromEntries(
        path.map((each, index) => [`level${index + 1}`, each])
      ),
      partNumber,
      description,
      material,
    })),
  })
}

// D6.5.3 as the AE submitted it: each of D6.5.2's items drafted, its
// sheet metal N/A where it has none, and checked by the LD.
// D6.5.4 as the LD submitted it: each drawing checked, the one Fail fixed
// and Closed, every row signed with the LD's initials.
function stageD654() {
  const checks = [
    [
      "Base Frame",
      "1. View Arrangements",
      "Pass",
      "Views are logical and clear.",
      "None",
    ],
    [
      "Base Frame",
      "2. Dimensional Accuracy",
      "Fail",
      "Missing overall length dimension on top view.",
      "Add 1250mm overall datum.",
    ],
    [
      "Worktable",
      "3. Technical Notes",
      "Pass",
      "Weld and finish notes complete.",
      "None",
    ],
    [
      "Guide Rail (2x)",
      "2. Dimensional Accuracy",
      "Pass",
      "Tolerances for the rail fit are accurate.",
      "None",
    ],
  ] as const

  return payloadOf({
    checks: checks.map(([drawing, focusArea, assessment, errors, action]) => ({
      reviewDate: "2027-04-17",
      drawing,
      focusArea,
      assessment,
      errors,
      action,
      issueStatus: "Closed",
      auditor: "NL",
    })),
  })
}

// D6.1 as the PM sent it, which locked it: the general arrangement drawing
// and the renders attached, the bill of materials left out, each QA
// verified, and the client's first open of the package recorded.
function stageD61(projectName: string) {
  const drawing = picture("p5a5-frame-assembly")[1]
  const render = picture("p5a3-layout-v4")[1]
  const pm = staffWith("PM").name

  return payloadOf({
    sentBy: pm,
    dateSent: "2027-04-18",
    sentTo: client.email,
    tdp: [
      {
        description: startingFiles[0]!,
        format: "PNG",
        attachment: `file:${drawing.id}`,
        qaVerified: "Yes",
      },
      {
        description: startingFiles[1]!,
        format: "PNG",
        attachment: `file:${render.id}`,
        qaVerified: "Yes",
      },
      { description: startingFiles[2]!, qaVerified: "Yes" },
    ],
    script: packageScriptFor({
      clientName: client.organisation,
      projectName,
      pmName: pm,
    }),
    emailSent: `Sent 18 Apr 2027, 10:00 to ${client.email}, with 2 files`,
    accessConfirmed: "Yes, 19 Apr 2027",
  })
}

// D6.2 as the PM sent it and submitted it once the client accepted, which
// locked it: the presentation set for 20 Apr 2027 at HQ, the invite's date
// and time filled into the script.
// D6.3 as the PM signed it after the presentation on 20 Apr 2027: the
// sheet's two sample comments, minor tweaks, no showstoppers, and both
// closing tasks Done.
// D6.5 as the PM signed it two days after D6.4 locked: the sheet's three
// sample revisions, all transferred.
function stageD65() {
  return payloadOf({
    revisions: [
      {
        source: "D6.4 Form",
        change: "Increase heating chamber volume by 15%",
        status: "Pending",
        notes: "Requires major CAD rework",
      },
      {
        source: "Scope Revision Sheet",
        change: "Abort the mobile application part of the project brief",
        status: "Aborted",
        notes:
          "Will remove all mobile UI/UX and API tasks from the engineering backlog.",
      },
      {
        source: "D6.3 Meeting",
        change: "Change control panel color to safety yellow",
        status: "Approved",
        notes: "Simple BOM update",
      },
    ],
    allTransferred: "Yes",
    pmSignature: { signedBy: "role:PM", signedAt: "2027-04-29T10:00:00.000Z" },
  })
}

// D6.6 as the PM submitted it, the day after D6.5 locked: the sheet's
// three sample changes, one needing a Change Order.
function stageD66() {
  return payloadOf({
    changes: [
      {
        change: "Increase heating chamber volume by 15%",
        inScope: "No",
        effort: 24,
        costImpact: 4500,
        directive: "Change Order Required",
      },
      {
        change: "Abort the mobile application part of the project brief",
        inScope: "N/A (Scope Reduction)",
        effort: -40,
        costImpact: 0,
        directive: "Execute Scope Reduction",
      },
      {
        change: "Change control panel color to safety yellow",
        inScope: "Yes",
        effort: 0.5,
        costImpact: 0,
        directive: "Execute Revision",
      },
    ],
    changeOrderNeeded: "Yes",
    pastTimeline: "No",
    readyForTickets: "Yes",
  })
}

// D6.6 as the LE signed it the day after the PM submitted it, which locked
// it.
function stageD66Signed() {
  return {
    ...stageD66(),
    leSignature: { signedBy: "role:LE", signedAt: "2027-05-01T10:00:00.000Z" },
  }
}

// D6.7 as the PM signed it once the LD marked both tickets Done: one per
// change D6.6 marked for execution, with D6.6's hours.
function stageD67() {
  return payloadOf({
    tickets: [
      {
        change: "Abort the mobile application part of the project brief",
        engineer: "Fiifi Acquah",
        cadTool: "Other",
        task: "Remove all mobile UI/UX and API tasks from the engineering backlog.",
        hours: -40,
        status: "Done",
      },
      {
        change: "Change control panel color to safety yellow",
        engineer: "Nii Lamptey",
        cadTool: "AutoCAD",
        task: "Update BOM color spec to Safety Yellow (RAL 1028).",
        hours: 0.5,
        status: "Done",
      },
    ],
    allDone: "Yes",
    filesSaved: "Yes",
    pmSignature: { signedBy: "role:PM", signedAt: "2027-05-08T10:00:00.000Z" },
  })
}

// D6.8 as the AE signed it once every revision ticket was Done: v2.0 with
// the sheet's four files attached, the Native CAD Assembly kept from the
// client, and both answers Yes.
function stageD68() {
  const files = [
    picture("p5a5-frame-assembly")[1],
    picture("p3a3-technical-diagram")[1],
    picture("p5a3-layout-v4")[1],
    picture("p4-5a-organ-structure")[1],
  ]

  const formats = ["PDF", "Excel/CSV", "JPG", ".iam / .ipt"]

  return payloadOf({
    newVersion: "v2.0",
    files: revisedFiles.map((description, index) => ({
      description,
      format: formats[index]!,
      file: `file:${files[index]!.id}`,
      version: "v2.0",
    })),
    archived: "Yes",
    readyForQa: "Yes",
    aeSignature: { signedBy: "role:AE", signedAt: "2027-05-15T10:00:00.000Z" },
  })
}

// D6.8 as D6.9 sent it back to the AE: the same package, the AE's
// signature cleared.
function stageD68SentBack() {
  return payloadOf(
    Object.fromEntries(
      Object.entries(stageD68()).filter(([key]) => key !== "aeSignature")
    )
  )
}

// D6.9 as the LD checked the round's D6.8: every check Pass and Yes, or,
// with `failed`, those checks Fail with a comment and No.
function stageD69(failed: number[] = []) {
  return payloadOf({
    checklist: revisionChecks.map((row, index) =>
      failed.includes(index)
        ? {
            ...row,
            status: "Fail",
            comments: "The hinge bracket now clashes with the lid at 90°",
          }
        : { ...row, status: "Pass", comments: "Checked against D6.7" }
    ),
    readyForLock: failed.length > 0 ? "No" : "Yes",
  })
}

// D6.9 as the HE signed it: every check Pass and Yes.
function stageD69Signed() {
  return payloadOf({
    ...stageD69(),
    heSignature: { signedBy: "role:HE", signedAt: "2027-05-17T10:00:00.000Z" },
  })
}

// D6.10 as the HE sent it to the client: the client's contact as the
// signatory and the sheet's terms on D6.8's v2.0.
function stageD610Sent() {
  const terms = declarationTerms("v2.0")

  return payloadOf({
    signatory: client.name,
    ...Object.fromEntries(termKeys.map((key, index) => [key, terms[index]!])),
    dateDispatched: "2027-05-18",
    dispatchConfirmed: "2027-05-18T09:00:00.000Z",
  })
}

// Round 1's D6.10 as the client sent it back: further revisions asked for,
// with the reason, and no signatures.
function stageD610Revisions() {
  return payloadOf({
    ...stageD610Sent(),
    decision: "Request further revisions",
    revisionReason:
      "The hopper still clashes with the frame when the carriage is fully back.",
  })
}

// Round 1's D6.10 as the client accepted it and the HE countersigned it,
// saved in the vault: the CAD lock.
function stageD610Accepted() {
  return payloadOf({
    ...stageD610Sent(),
    decision: "Accept and sign",
    clientSignature: {
      signedBy: "role:Client",
      signedAt: "2027-05-18T12:00:00.000Z",
    },
    clientSignedDate: "2027-05-18",
    vaultSaved: "Yes",
    heSignature: { signedBy: "role:HE", signedAt: "2027-05-19T09:00:00.000Z" },
    heSignedDate: "2027-05-19",
  })
}

// T3.D4.8a as the PM signed it: the AE on the drafting, every asset ready
// and the baseline on T3.D1.3a's specifications.
function stageT3D48a() {
  return payloadOf({
    roster: [
      {
        engineer: "Fiifi Acquah",
        skillset: "3D Modeling/Surfacing",
        allocatedHours: "16 Hrs",
        startDate: "2027-03-01",
        targetDate: "2027-03-08",
      },
    ],
    digitalAccess: digitalAssets.map((asset) => ({
      resource: asset.resource,
      status: asset.statuses[0],
    })),
    technicalBaseline: technicalBaseline.map((row, index) => ({
      parameter: row.parameter,
      reference: row.reference,
      requirement: ["ISO", "General", "STEP"][index]!,
    })),
    aeSignature: { signedBy: "role:AE", signedAt: "2027-02-26T10:00:00.000Z" },
    pmSignature: { signedBy: "role:PM", signedAt: "2027-02-27T10:00:00.000Z" },
  })
}

// D7.1 as the AE submitted it: the sheet's raw materials and bought-in
// parts, answered Yes, waiting for the LE to sign.
function stageD71() {
  return payloadOf({
    rawMaterials: [
      {
        partNumber: "RM-001",
        description: "Main Frame Tubing",
        specification: "Stainless Steel 304",
        dimensions: "40mm x 40mm x 2mm",
        quantity: 12,
        unit: "Meters",
        notes: "Food-grade finish",
      },
      {
        partNumber: "RM-002",
        description: "Hopper Sheet",
        specification: "Stainless Steel 304",
        dimensions: "1250mm x 2500mm x 1.5mm",
        quantity: 2,
        unit: "Sheets",
      },
      {
        partNumber: "RM-003",
        description: "Blade Shaft Stock",
        specification: "EN8 Carbon Steel",
        dimensions: "Ø25mm round bar",
        quantity: 1.5,
        unit: "Meters",
      },
    ],
    components: [
      {
        partNumber: "CT-001",
        description: "Drive Motor",
        manufacturer: "WEG or equal",
        technicalSpecs: "1.5 kW, 1400 rpm, 3-phase",
        quantity: 1,
        unit: "Units",
      },
      {
        partNumber: "CT-002",
        description: "Variable Speed Controller",
        manufacturer: "Schneider",
        technicalSpecs: "Altivar 1.5 kW",
        quantity: 1,
        unit: "Units",
      },
      {
        partNumber: "CT-003",
        description: "M8 Hex Bolts",
        manufacturer: "Any",
        technicalSpecs: "Stainless A2, 30mm",
        quantity: 2,
        unit: "Sets",
        notes: "Boxes of 50",
      },
    ],
    bomSynced: "Yes",
  })
}

// D7.1 as the LE signed it, which locked it.
function stageD71Signed() {
  return {
    ...stageD71(),
    leSignature: { signedBy: "role:LE", signedAt: "2027-05-23T09:00:00.000Z" },
  }
}

// D7.2 as the PO submitted it: the sheet's four categories, GHS 98,000 in
// all against D4.8's GHS 94,400, and one long-lead motor, waiting for the
// FO.
function stageD72() {
  return payloadOf({
    categories: [
      {
        category: "Raw Materials (Steel, Plastics)",
        items: 15,
        budget: 30000,
        sourcing: "Local - Suame Magazine",
        leadTimeWarning: "Low risk - Same day delivery",
      },
      {
        category: "COTS - Electronics & Sensors",
        items: 8,
        budget: 20000,
        sourcing: "Import - Digikey/Mouser",
        leadTimeWarning: "High risk - 14 Days customs clearance",
      },
      {
        category: "COTS - Motors & Mechanical",
        items: 5,
        budget: 40000,
        sourcing: "Local Distributors in Accra",
        leadTimeWarning: "Medium risk - 3 Days",
      },
      {
        category: "Fasteners & Consumables",
        items: 20,
        budget: 8000,
        sourcing: "Local Hardware Stores",
        leadTimeWarning: "Low risk",
      },
    ],
    longLeadItems: [
      {
        description: "Specialized 5HP Motor",
        onSiteDate: "2027-06-15",
        maxLeadTime: "7 Days",
        action: "Issue RFQ immediately - Do not wait for steel orders",
      },
    ],
    allocatedBudget: "GHS 94,400.00",
    overrun: "GHS 3,600.00",
    overBudget: "Yes",
  })
}

// D7.2 as the FO signed it, which locked it: within budget once the motors
// came down to GHS 36,400.
function stageD72Signed() {
  const submitted = stageD72()

  const categories = z
    .array(z.record(z.string(), z.json()))
    .parse(submitted.categories)

  return {
    ...submitted,
    categories: categories.map((row) =>
      row.category === "COTS - Motors & Mechanical"
        ? { ...row, budget: 36400 }
        : row
    ),
    overrun: "",
    overBudget: "No",
    budgetAligned: "Yes",
    foSignature: { signedBy: "role:FO", signedAt: "2027-05-27T09:00:00.000Z" },
  }
}

// D7.4's comparison of the three raw materials quotes, as the PO submitted
// it to the HE: Tema Metals Ltd picked for the lowest price and the longest
// warranty. Locked, as the HE signed it, which started D7.5's order.
function comparison(state: "submitted" | "locked"): SeedRecord {
  const quoted = [
    [
      "Kumasi Steel Works",
      18500,
      14,
      "50% advance, 50% on delivery",
      "6 months",
      "9/10 - Highly Reliable",
    ],
    [
      "Tema Metals Ltd",
      16200,
      10,
      "30 days after delivery",
      "12 months",
      "8/10 - Reliable",
    ],
    ["Accra Steel Supply", 17900, 21, "100% advance", "None", "New Vendor"],
  ] as const

  return {
    toolId: "D7.4",
    cycle: 1,
    state,
    day: 160,
    payload: payloadOf({
      category: "Raw Materials (Steel, Plastics)",
      targetItem: "Raw Materials (Steel, Plastics)",
      vendors: quoted.map(
        (
          [
            vendorName,
            totalPrice,
            leadTime,
            paymentTerms,
            warranty,
            performance,
          ],
          index
        ) => ({
          rfqNumber: formatNumber(sequences.rfq, seededRfq.period, index + 1),
          ...(state === "locked" && { vendorName }),
          totalPrice,
          leadTime,
          paymentTerms,
          warranty,
          performance,
        })
      ),
      selectedVendor: "Tema Metals Ltd",
      justification:
        "Lowest total at GHS 16,200 with the shortest lead time and a 12-month warranty; it supplied our last two frames on time.",
      readyForOrder: "Yes",
      ...(state === "locked" && {
        heSignature: {
          signedBy: "role:HE",
          signedAt: "2027-05-31T10:00:00.000Z",
        },
      }),
    }),
  }
}

// The running count the seeded orders' numbers take, kept past them as the
// RFQs' is, so the next order started takes the number after.
export const seededPo = { period: "26", value: 1 }

// D7.5's order to Tema Metals Ltd, as the app started it when D7.4 locked:
// the vendor, its RFQ's delivery location and items and its payment terms.
// Submitted, the PO priced the lines to the GHS 16,200 quote with the VAT
// and gave the delivery date; approved, the FO answered Yes and signed;
// locked, the PO sent it to the vendor, which started D7.6's delivery.
function purchaseOrder(
  state: "draft" | "submitted" | "approved" | "locked"
): SeedRecord {
  const items = [
    [
      "Main Frame Tubing - Stainless Steel 304 - 40mm x 40mm x 2mm",
      "RM-001",
      12,
      "Meters",
      950,
    ],
    [
      "Hopper Sheet - Stainless Steel 304 - 1250mm x 2500mm x 1.5mm",
      "RM-002",
      2,
      "Sheets",
      2100,
    ],
  ] as const

  const priced = state !== "draft"

  return {
    toolId: "D7.5",
    cycle: 1,
    state,
    day: 161,
    payload: payloadOf({
      category: "Raw Materials (Steel, Plastics)",
      poNumber: formatNumber(sequences.po, seededPo.period, 1),
      vendorName: "Tema Metals Ltd",
      deliveryAddress: "IMHOGEN HQ, Kumasi",
      paymentTerms: "30 days after delivery",
      lines: items.map(
        ([description, partNumber, quantity, uom, unitPrice]) => ({
          description,
          partNumber,
          quantity,
          uom,
          ...(priced && { unitPrice, totalPrice: quantity * unitPrice }),
        })
      ),
      ...(priced && {
        expectedDelivery: "2027-06-15",
        vat: 600,
        subtotal: "GHS 15,600.00",
        grandTotal: "GHS 16,200.00",
        specialInstructions:
          "Deliver to the workshop gate between 8am and 4pm; call Kofi on arrival.",
      }),
      ...((state === "approved" || state === "locked") && {
        fundsReleased: "Yes",
        foSignature: {
          signedBy: "role:FO",
          signedAt: "2027-06-02T11:00:00.000Z",
        },
      }),
      ...(state === "locked" && {
        dispatchSignature: {
          signedBy: "role:PO",
          signedAt: "2027-06-02T14:30:00.000Z",
        },
      }),
    }),
  }
}

const deliveredTubing =
  "Main Frame Tubing - Stainless Steel 304 - 40mm x 40mm x 2mm"

const deliveredSheet =
  "Hopper Sheet - Stainless Steel 304 - 1250mm x 2500mm x 1.5mm"

// D7.6's first delivery against the order, as the app started it when the
// order was sent. Submitted, the IO logged waybill WB-4471 with all 12 m of
// tubing and both sheets; locked, QA passed the tubing, rejected the
// sheets as dented, told the vendor and signed.
function delivery(state: "draft" | "submitted" | "locked"): SeedRecord {
  const logged = state !== "draft"

  return {
    toolId: "D7.6",
    cycle: 1,
    state,
    day: 163,
    payload: payloadOf({
      category: "Raw Materials (Steel, Plastics)",
      items: logged
        ? [
            {
              sn: "2.1",
              description: deliveredTubing,
              qtyOrdered: 12,
              qtyReceived: 12,
            },
            {
              sn: "2.2",
              description: deliveredSheet,
              qtyOrdered: 2,
              qtyReceived: 2,
            },
          ]
        : [{ sn: "2.1" }, { sn: "2.2" }],
      ...(logged && {
        waybillNumber: "WB-4471",
        dateReceived: "2027-06-14",
      }),
      ...(state === "locked" && {
        inspection: [
          {
            sn: "2.1",
            visualCondition: "Good",
            specMatch: "Yes",
            qaStatus: "PASS",
          },
          {
            sn: "2.2",
            visualCondition: "Damaged Item",
            specMatch: "No",
            qaStatus: "REJECT",
            notes: "Both sheets dented along one edge in transit.",
          },
        ],
        discrepancy: "Yes",
        vendorNotified: "Yes",
        handover: "Yes",
        qaSignature: {
          signedBy: "role:QA",
          signedAt: "2027-06-14T15:00:00.000Z",
        },
      }),
    }),
  }
}

// The follow-up delivery the rejected sheets started, waiting for the IO.
function followUpDelivery(): SeedRecord {
  return {
    toolId: "D7.6",
    cycle: 2,
    state: "draft",
    day: 164,
    payload: payloadOf({
      category: "Raw Materials (Steel, Plastics)",
      items: [{ sn: "2.2" }],
    }),
  }
}

// The other three D7.2 categories, each ordered and delivered in full, so
// every order has a locked delivery and D7.7 opens: a sent D7.5 like the
// steel's, with one line and no number of its own, and a locked D7.6 that
// passed it.
const deliveredInFull = [
  [
    "COTS - Electronics & Sensors",
    "Proximity Sensor M12",
    "EL-001",
    2,
    "Units",
  ],
  ["COTS - Motors & Mechanical", "Gear Motor 0.75 kW", "MM-001", 1, "Units"],
  ["Fasteners & Consumables", "M8 Hex Bolt Kit", "FC-001", 1, "Kits"],
] as const

function ordersDeliveredInFull(): SeedRecord[] {
  const sent = purchaseOrder("locked")

  return deliveredInFull.flatMap(
    ([category, description, partNumber, quantity, uom], index) => [
      {
        ...sent,
        cycle: index + 2,
        day: 162,
        payload: {
          ...sent.payload,
          category,
          poNumber: "",
          lines: [
            {
              description,
              partNumber,
              quantity,
              uom,
              unitPrice: 100,
              totalPrice: quantity * 100,
            },
          ],
          vat: 0,
          subtotal: `GHS ${quantity * 100}.00`,
          grandTotal: `GHS ${quantity * 100}.00`,
        },
      },
      {
        toolId: "D7.6",
        cycle: index + 3,
        state: "locked",
        day: 163,
        payload: payloadOf({
          category,
          waybillNumber: `WB-48${index + 1}0`,
          dateReceived: "2027-06-14",
          items: [
            {
              sn: "2.1",
              description,
              qtyOrdered: quantity,
              qtyReceived: quantity,
            },
          ],
          inspection: [
            {
              sn: "2.1",
              visualCondition: "Good",
              specMatch: "Yes",
              qaStatus: "PASS",
            },
          ],
          discrepancy: "No",
          handover: "Yes",
          qaSignature: {
            signedBy: "role:QA",
            signedAt: "2027-06-14T16:00:00.000Z",
          },
        }),
      },
    ]
  )
}

// D7.7's ledger once the steel arrived: the IO put the passed tubing in a
// bin, listed the two rejected sheets as still owed, answered 4.0 Yes,
// signed and submitted it. It waits for the LO to approve, or, locked, the
// LO approved it, which opened Workbook 8.
function inventoryLedger(
  state: "submitted" | "locked" = "submitted"
): SeedRecord {
  return {
    toolId: "D7.7",
    state,
    day: 165,
    payload: payloadOf({
      stagingLocation: "Bay 3, Fabrication Hall",
      stock: [
        {
          description: deliveredTubing,
          partNumber: "RM-001",
          qtyAllocated: 12,
          unit: "Meters",
          binRef: "B3-01",
          notes: "Batch TM-2706",
        },
        ...deliveredInFull.map(
          ([, description, partNumber, quantity, uom], index) => ({
            description,
            partNumber,
            qtyAllocated: quantity,
            unit: uom,
            binRef: `B3-0${index + 2}`,
          })
        ),
      ],
      shortages: [
        {
          description: deliveredSheet,
          partNumber: "RM-002",
          qtyMissing: 2,
          expectedDate: "2027-06-24",
          impact: "High - Cannot close the hopper without them",
        },
      ],
      criticalInStock: "Yes",
      withdrawalAuthorized: "Yes",
      ioSignature: {
        signedBy: "role:IO",
        signedAt: "2027-06-15T10:00:00.000Z",
      },
    }),
  }
}

// D8.2's checklist for the first shift after the handover: the Workshop
// Supervisor found the bandsaw blade cracked and replaced it, passed every
// other check, answered 3.0 Yes, signed and submitted it, which locked it.
function shiftChecklist(): SeedRecord {
  const checks = [
    ["Welding Stations", "Shielding gas levels sufficient (>20%)?", "Pass"],
    ["Welding Stations", "Wire feed smooth and tip clean?", "Pass"],
    [
      "Cutting (Bandsaw/Grinders)",
      "Blades/Discs sharp and free of cracks?",
      "Fail",
    ],
    ["Measurement Tools", "Calipers/Squares zeroed and calibrated?", "Pass"],
    ["Fixtures & Jigs", "Jigs clear of debris and clamps functioning?", "N/A"],
  ] as const

  return {
    toolId: "D8.2",
    state: "locked",
    day: 168,
    payload: payloadOf({
      shiftDate: "2027-06-21",
      supervisor: "Daniel Amoako",
      cellArea: "Heavy Welding Bay 1",
      checks: checks.map(([category, check, status]) => ({
        category,
        check,
        status,
        correctiveAction:
          status === "Fail" ? "Replaced the cracked bandsaw blade" : "",
        checkedBy: "DA",
      })),
      authorized: "Yes",
      wsSignature: {
        signedBy: "role:WS",
        signedAt: "2027-06-21T06:30:00.000Z",
      },
    }),
  }
}

// D8.3's log for that shift: the Workshop Supervisor briefed both
// technicians on hot work by the bandsaw, sent Joseph Kuffour for steel toe
// boots before he went on the floor, signed and submitted it. Akwasi
// Frimpong signed his row at the start of the shift; Joseph's row waits for
// his signature, which locks the log. Locked, Joseph signed too.
function safetyBriefing(
  state: "submitted" | "locked" = "submitted"
): SeedRecord {
  return {
    toolId: "D8.3",
    state,
    day: 168,
    payload: payloadOf({
      shiftDate: "2027-06-21",
      supervisor: "Daniel Amoako",
      topic: "Hot work and sparks at the bandsaw",
      attendance: [
        {
          technician: "Akwasi Frimpong",
          taskRole: "MIG welding, base frame",
          safetyGlasses: "Yes",
          weldingHelmet: "Yes",
          gloves: "Yes",
          steelToeBoots: "Yes",
          technicianSignature: {
            signedBy: "handle:tech2",
            signedAt: "2027-06-21T06:42:00.000Z",
          },
        },
        {
          technician: "Joseph Kuffour",
          taskRole: "Bandsaw cutting, carriage rails",
          safetyGlasses: "Yes",
          weldingHelmet: "N/A",
          gloves: "Yes",
          steelToeBoots: "No",
          ...(state === "locked" && {
            technicianSignature: {
              signedBy: "handle:tech",
              signedAt: "2027-06-21T06:51:00.000Z",
            },
          }),
        },
      ],
      deniedEntry: "Yes",
      wsSignature: {
        signedBy: "role:WS",
        signedAt: "2027-06-21T06:35:00.000Z",
      },
    }),
  }
}

// D8.1's work order for that shift: the Workshop Supervisor gave Joseph
// Kuffour the bandsaw cut, marked it Done and signed it off, and gave
// Akwasi Frimpong the base frame, still Pending when the MIG welder's wire
// feed jammed. The WS logged the breakdown, checked the cut against its
// drawing, signed and submitted it. It waits for the Lead Engineer.
function jobProcess(): SeedRecord {
  return {
    toolId: "D8.1",
    state: "submitted",
    day: 168,
    payload: payloadOf({
      shiftDate: "2027-06-21",
      supervisor: "Daniel Amoako",
      target: "Complete the main chassis cut list and base frame",
      tasks: [
        {
          description: "Cut 50x50mm RHS to 2m lengths",
          drawing: "DWG-101-A",
          technician: "Joseph Kuffour",
          machinery: "Bandsaw",
          hours: 2,
          status: "Done",
          signOff: {
            signedBy: "role:WS",
            signedAt: "2027-06-21T10:15:00.000Z",
          },
        },
        {
          description: "MIG weld the base frame",
          drawing: "DWG-102-B",
          technician: "Akwasi Frimpong",
          machinery: "MIG welder",
          hours: 4,
          status: "Pending",
        },
      ],
      roadblocks: "Yes",
      escalationNotes:
        "The MIG welder's wire feed jammed at 11:00. The spare liner arrives tomorrow, so the base frame carries to the next shift.",
      verified: "Yes",
      wsSignature: {
        signedBy: "role:WS",
        signedAt: "2027-06-21T16:30:00.000Z",
      },
    }),
  }
}

// D8.4's traveler for the Main Chassis Frame, as submitted or locked once
// the Lead Engineer approved it. As a draft, the Workshop
// Supervisor signed off stages 1 to 4 over four days, stage 5 is finished
// and waits for its sign-off, and the batch needs a D8.5 check before the
// coat, which no locked D8.5 has cleared, so stage 6 waits. Submitted,
// every stage is signed off, no check was needed, the assembly is
// complete and the WS signed it.
function routingTraveler(state: "draft" | "submitted" | "locked"): SeedRecord {
  const submitted = state !== "draft"

  const finished = [
    ["Joseph Kuffour", "2027-06-21"],
    ["Joseph Kuffour", "2027-06-22"],
    ["Akwasi Frimpong", "2027-06-23"],
    ["Akwasi Frimpong", "2027-06-24"],
    ["Joseph Kuffour", "2027-06-25"],
    ["Akwasi Frimpong", "2027-06-28"],
  ] as const

  return {
    toolId: "D8.4",
    state,
    day: 170,
    payload: payloadOf({
      batchName: "Main Chassis Frame",
      issuedBy: "Daniel Amoako",
      dateIssued: "2027-06-21",
      stages: travelerStages.map(({ stage, process, tools }, index) => {
        const [technician, completedOn] = finished[index]!
        const signs = submitted || index < 4

        return {
          stage,
          process,
          tools,
          technician,
          completedOn,
          ...(signs && {
            signOff: {
              signedBy: "role:WS",
              signedAt: `${completedOn}T16:00:00.000Z`,
            },
          }),
        }
      }),
      qcRequired: submitted ? "No" : "Yes",
      ...(!submitted && { qcAttached: "No" }),
      ...(submitted && {
        complete: "Yes",
        wsSignature: {
          signedBy: "role:WS",
          signedAt: "2027-06-28T17:00:00.000Z",
        },
      }),
    }),
  }
}

// A D8.5 inspection of the Main Chassis Frame, the `cycle`th. Held, the QA
// Officer found the weld undercut and held the batch; cleared, the weld
// was ground out and re-welded during the next inspection, which cleared
// it; submitted, the Workshop Supervisor asked for a check before the
// coat, which waits for the QA Officer.
function inspection(
  cycle: number,
  outcome: "held" | "cleared" | "submitted"
): SeedRecord {
  const day = `2027-06-${String(24 + cycle).padStart(2, "0")}`

  const tolerances = [
    "2000mm ± 2mm",
    "Max 3mm diff",
    "Continuous; no porosity",
    "Aligns with motor mount",
  ]

  const answers = {
    held: [
      ["2001mm", POINT_PASS, "Within tolerance"],
      ["1.5mm diff", POINT_PASS, "Verified with tape"],
      ["Undercut detected", REWORK, "Grind and re-weld joint A4"],
      ["Perfect alignment", POINT_PASS, "Test fitted with actual motor"],
    ],
    cleared: [
      ["2000mm", POINT_PASS, "Within tolerance"],
      ["1mm diff", POINT_PASS, "Verified with tape"],
      ["Continuous", REWORK, "Joint A4 ground out and re-welded"],
      ["Perfect alignment", POINT_PASS, "Test fitted with actual motor"],
    ],
  } as const

  const decided = outcome !== "submitted"

  return {
    toolId: "D8.5",
    cycle,
    state: decided ? "locked" : "submitted",
    day: 172 + cycle,
    payload: payloadOf({
      batchName: "Main Chassis Frame",
      qaOfficer: "Mavis Hammond",
      inspectionDate: day,
      points: startingPoints.map((parameter, index) => ({
        parameter,
        tolerance: tolerances[index]!,
      })),
      ...(decided && {
        results: answers[outcome].map(([measured, status, notes], index) => ({
          sn: `2.${index + 1}`,
          measured,
          status,
          notes,
        })),
      }),
      ...(outcome === "held" && { rework: "No", cleared: "No" }),
      ...(outcome === "cleared" && {
        rework: "Yes",
        correctiveAction:
          "Welder instructed to grind out the undercut and re-weld. Passed second inspection at 14:00.",
        cleared: "Yes",
      }),
      ...(decided && {
        result: outcome === "cleared" ? "Cleared" : "Held",
        qaSignature: {
          signedBy: "role:QA",
          signedAt: `${day}T15:00:00.000Z`,
        },
      }),
    }),
  }
}

// D8.4's traveler for the Hopper Assembly, the second batch, locked with
// no QC check needed.
function secondBatch(): SeedRecord {
  const traveler = routingTraveler("locked")

  return {
    ...traveler,
    cycle: 2,
    day: 171,
    payload: { ...traveler.payload, batchName: "Hopper Assembly" },
  }
}

// D8.6, submitted: the Workshop Supervisor marked their three checks Done,
// set the machine in Testing Bay 2 for testing from 5 Jul 2027 and signed.
// The QA Officer's rework item waits as Pending.
function completionNotice(): SeedRecord {
  return {
    toolId: "D8.6",
    state: "submitted",
    day: 180,
    payload: payloadOf({
      supervisorChecks: supervisorChecks.map((row) => ({
        ...row,
        status: CHECK_DONE,
      })),
      qaChecks: qaChecks.map((row) => ({ ...row, status: CHECK_PENDING })),
      machineLocation: "Testing Bay 2",
      targetDate: "2027-07-05",
      closed: "Yes",
      wsSignature: {
        signedBy: "role:WS",
        signedAt: "2027-06-30T16:00:00.000Z",
      },
    }),
  }
}

// D8.6 as the Lead Engineer locked it: every row Done, the QA Officer's
// and the LE's signatures, a day after the WS submitted it.
function lockedNotice(): SeedRecord {
  const notice = completionNotice()

  return {
    ...notice,
    state: "locked",
    day: notice.day + 1,
    payload: {
      ...notice.payload,
      qaChecks: qaChecks.map((row) => ({ ...row, status: CHECK_DONE })),
      qaSignature: {
        signedBy: "role:QA",
        signedAt: "2027-07-01T10:00:00.000Z",
      },
      leSignature: {
        signedBy: "role:LE",
        signedAt: "2027-07-01T15:00:00.000Z",
      },
    },
  }
}

// D9.1 as the QA Officer prepared testing: a draft with the calipers
// failing, out for calibration, or every item Pass, signed and locked.
function qaChecklist(state: "draft" | "locked"): SeedRecord {
  const locked = state === "locked"

  const answers: JsonObject = {
    qaOfficer: "Mavis Hammond",
    prepDate: "2027-07-02",
    unitLocation: "Testing Bay 2",
    leadEngineer: "Efua Mensah",
    checks: prepChecks.map((row, index) => ({
      ...row,
      status: !locked && index === 2 ? QA_FAIL : QA_PASS,
      notes:
        !locked && index === 2
          ? "Outside micrometer out for calibration until 6 Jul"
          : "",
    })),
    latestRevisions: "Yes",
  }

  if (locked) {
    answers.qaSignature = {
      signedBy: "role:QA",
      signedAt: "2027-07-02T14:00:00.000Z",
    }
  }

  return { toolId: "D9.1", state, day: 183, payload: payloadOf(answers) }
}

// A run of D9.2 the app started once D9.1 locked: a draft on the sheet's
// five checks, or locked by the QA Officer, every check Pass, or with the
// weld spatter failing at `failing` severity.
function visualRun(
  cycle: number,
  state: "draft" | "locked",
  failing?: string
): SeedRecord {
  const started: JsonObject = {
    run: cycle,
    qaOfficer: "Mavis Hammond",
    inspectionDate: "2027-07-03",
    checks: surfaceChecks.map((row) => ({ ...row, severity: NOT_APPLICABLE })),
  }

  if (state === "draft") {
    return { toolId: "D9.2", cycle, state, day: 184, payload: started }
  }

  const answers: JsonObject = {
    ...started,
    timeStarted: "09:30",
    method: "Visual",
    checks: surfaceChecks.map((row, index) =>
      failing && index === 1
        ? {
            ...row,
            result: VISUAL_FAIL,
            location: "Underside of the hopper weld seam",
            severity: failing,
            action: "Chip and grind the spatter smooth",
          }
        : { ...row, result: VISUAL_PASS, severity: NOT_APPLICABLE }
    ),
    passedVisual: failing === "High" ? "No" : "Yes",
    ncrIssued: failing ? "Yes" : NOT_APPLICABLE,
    qaSignature: {
      signedBy: "role:QA",
      signedAt: "2027-07-03T11:00:00.000Z",
    },
  }

  return {
    toolId: "D9.2",
    cycle,
    state,
    day: 184,
    payload: payloadOf(answers),
  }
}

// A run of D9.3 the app started once D9.2's first run locked: a draft, or
// measured and signed by the QA Officer, then submitted with the hopper
// width out of tolerance, waiting on the LE, or approved with every line
// PASS.
function auditRun(
  cycle: number,
  state: "draft" | "submitted" | "locked",
  fails = false
): SeedRecord {
  const started: JsonObject = { run: cycle, qaOfficer: "Mavis Hammond" }

  if (state === "draft") {
    return { toolId: "D9.3", cycle, state, day: 185, payload: started }
  }

  const failing = state === "submitted" || fails

  const line = (
    feature: string,
    nominal: number,
    tolerance: string,
    actual: number,
    status: string
  ) => ({
    feature,
    nominal,
    tolerance,
    actual,
    variance: differenceText(actual, nominal, true),
    status,
  })

  const answers: JsonObject = {
    ...started,
    measurementTools: "Digital Caliper, Height Gauge",
    dimensions: [
      line("Overall Chassis Length", 1500, "± 2.0", 1501.5, AUDIT_PASS),
      line(
        "Hopper Mouth Width",
        420,
        "± 1.0",
        failing ? 422.5 : 420.5,
        failing ? AUDIT_FAIL : AUDIT_PASS
      ),
      line("Blade Shaft Diameter", 25, "+0.0 / -0.05", 24.98, AUDIT_PASS),
    ],
    withinTolerance: failing ? "No" : "Yes",
    qaSignature: {
      signedBy: "role:QA",
      signedAt: "2027-07-04T10:00:00.000Z",
    },
  }

  if (state === "locked") {
    answers.leSignature = {
      signedBy: "role:LE",
      signedAt: "2027-07-04T15:00:00.000Z",
    }
  }

  return {
    toolId: "D9.3",
    cycle,
    state,
    day: 185,
    payload: payloadOf(answers),
  }
}

// A run of D9.4 the app started once D9.3's first run locked: a draft, or
// tested and signed by the QA Officer and approved by the LE with the base
// frame bending past its maximum.
function loadRun(
  cycle: number,
  state: "draft" | "locked",
  passing = false
): SeedRecord {
  // A later run starts once the rework that sent the part back is approved.
  const started: JsonObject = {
    run: cycle,
    testEngineer: "Mavis Hammond",
    testDate: cycle === 1 ? "2027-07-05" : "2027-07-09",
  }

  if (state === "draft") {
    return {
      toolId: "D9.4",
      cycle,
      state,
      day: cycle === 1 ? 186 : 190,
      payload: started,
    }
  }

  const answers: JsonObject = {
    ...started,
    environment: "Test Bay 1",
    functionalTests: [
      {
        mechanism: "Carriage Slide",
        expected: "Smooth travel end to end; Spikes hold the meat",
        observation: "Smooth travel",
        status: LOAD_PASS,
      },
      {
        mechanism: "Emergency Stop",
        expected: "Blade stops within 2 seconds",
        observation: "Stopped in 1.4 seconds",
        status: LOAD_PASS,
      },
    ],
    loadTests: [
      {
        component: "Main Base Frame",
        appliedLoad: "500 kg static load",
        maxDeflection: 0.5,
        actualDeflection: passing ? 0.3 : 0.8,
        status: passing ? LOAD_PASS : LOAD_FAIL,
      },
      {
        component: "Hopper Bracket",
        appliedLoad: "50 kg static load",
        maxDeflection: 0.3,
        actualDeflection: 0.1,
        status: LOAD_PASS,
      },
    ],
    passedAll: passing ? "Yes" : "No",
    ncrTagged: passing ? NOT_APPLICABLE : "Yes",
    testSignature: {
      signedBy: "role:QA",
      signedAt: "2027-07-05T10:00:00.000Z",
    },
    leSignature: {
      signedBy: "role:LE",
      signedAt: "2027-07-05T15:00:00.000Z",
    },
  }

  return {
    toolId: "D9.4",
    cycle,
    state,
    day: 186,
    payload: payloadOf(answers),
  }
}

// D9.7's release certificate, open once D9.4's first run locked: a draft
// the QA Officer has not touched; submitted, given the serial number and
// the day, answered as the records stand and signed by the QA; or signed by
// the LE too, waiting on the HE, or by the HE as well, locked; the
// project's one NCR was waived.
function release(
  state: "draft" | "submitted" | "leSigned" | "locked"
): SeedRecord {
  if (state === "draft") {
    return { toolId: "D9.7", cycle: 1, state, day: 188, payload: {} }
  }

  const submitted: JsonObject = {
    serialNumber: "IMHO-27-001",
    releaseDate: "2027-07-08",
    ncrsRaised: "Yes",
    allReworked: "Yes",
    // The evidence kept at submit, as the records stood.
    compliance: [
      ["D9.2", "Visual & Surface Inspection Log", "WAIVED", "2027-07-03"],
      ["D9.3", "Dimensional Audit Report (GD&T)", "PASS", "2027-07-04"],
      ["D9.4", "Load & Function Test Report", "PASS", "2027-07-05"],
    ].map(([tool, document, status, datePassed]) => ({
      document,
      tool,
      cycle: 1,
      report: `${tool} · Run 1`,
      status,
      datePassed,
      initials: "MH",
    })),
    ncrs: [
      {
        tool: "D9.5",
        cycle: 1,
        report: "D9.5 Non-Conformance Report",
        ncrNumber: formatNumber(sequences.ncr, seededNcr.period, 1),
        decision: USE_AS_IS,
      },
    ],
    qaSignature: {
      signedBy: "role:QA",
      signedAt: "2027-07-08T09:00:00.000Z",
    },
  }

  return {
    toolId: "D9.7",
    cycle: 1,
    state: state === "locked" ? "locked" : "submitted",
    day: 188,
    payload:
      state === "submitted"
        ? submitted
        : {
            ...submitted,
            leSignature: {
              signedBy: "role:LE",
              signedAt: "2027-07-08T12:00:00.000Z",
            },
            ...(state === "locked" && {
              heSignature: {
                signedBy: "role:HE",
                signedAt: "2027-07-08T15:00:00.000Z",
              },
            }),
          },
  }
}

// D9.8's delivery notice, open once D9.7 locked, filled in by the QA with
// the certificate on the machine and the machine crated, and submitted,
// waiting on the PM's signature, or signed by the PM, locked.
function deliveryNotice(state: "submitted" | "locked"): SeedRecord {
  return {
    toolId: "D9.8",
    cycle: 1,
    state,
    day: 189,
    payload: {
      issuedBy: "Mavis Hammond",
      noticeDate: "2027-07-09",
      receivingPm: staffWith("PM").name,
      certificateAttached: "Yes",
      crated: "Yes",
      targetDate: "2099-07-15",
      location: "Kumasi Meat Market, Stall 14, Adum",
      transport: "Requires forklift at destination; Keep dry",
      phaseClosed: "Yes",
      ...(state === "locked" && {
        pmSignature: {
          signedBy: "role:PM",
          signedAt: "2027-07-10T09:00:00.000Z",
        },
      }),
    },
  }
}

// D10.1 as the AE submitted it: two shop-floor changes, one picked from the
// D6.5.2 decomposition, all three sync answers Yes, waiting on the LE.
function asBuiltModification(state: "submitted" | "locked"): SeedRecord {
  return {
    toolId: "D10.1",
    cycle: 1,
    state,
    day: 190,
    payload: {
      executingCadEngineer: "Fiifi Acquah",
      // The review can't be in the future: the seed's day, or today while
      // the clock is still before it.
      dateOfReview: [
        "2027-07-11",
        new Date().toISOString().slice(0, 10),
      ].sort()[0]!,
      modifications: [
        {
          component: "Hopper Lip Guard",
          originalSpec: "2 mm Mild Steel Sheet",
          actualModification: "Drilled out to M10 Clearance",
        },
        {
          component: "Discharge Chute Bracket",
          originalSpec: "Mild Steel Angle 40x40x5",
          actualModification:
            "Bracket moved 15 mm outward to clear the motor housing",
        },
      ],
      modelUpdated: "Yes",
      drawingsExported: "Yes",
      bomUpdated: "Yes",
      ...(state === "locked" && {
        leSignature: {
          signedBy: "role:LE",
          signedAt: "2027-07-12T09:00:00.000Z",
        },
      }),
    },
  }
}

// D10.2 as the LE submitted it: every section of both manuals Approved and
// both manuals confirmed complete, waiting on the Head of Engineering.
function technicalAuthoring(state: "submitted" | "locked"): SeedRecord {
  const rows = (from: number, sections: string[], experts: string[]) =>
    sections.map((section, index) => ({
      sn: `${from}.${index + 1}`,
      section,
      expert: experts[index % experts.length]!,
      status: APPROVED,
      ...(from === 2 && index === 0 && { notes: "Updated 3D renders added" }),
    }))

  return {
    toolId: "D10.2",
    cycle: 1,
    state,
    day: 195,
    payload: {
      writer: staffWith("LE").name,
      startDate: "2027-07-13",
      targetDate: "2027-07-27",
      userManual: rows(2, userManualSections, [
        staffWith("LE").name,
        staffWith("QA").name,
      ]),
      maintenanceGuide: rows(3, maintenanceSections, [
        staffWith("WS").name,
        staffWith("PO").name,
      ]),
      complete: "Yes",
      ...(state === "locked" && {
        heSignature: {
          signedBy: "role:HE",
          signedAt: "2027-07-28T09:00:00.000Z",
        },
      }),
    },
  }
}

// D10.3 as the AE submitted it: the brief, Pr-Set and certificate shown
// from the app, the as-built drawings and both manuals uploaded, every
// document Included and Verified, waiting on the Lead Engineer.
function technicalDataPackage(state: "submitted" | "locked"): SeedRecord {
  const [drawings, manual, guide] = packageFiles

  const files = [undefined, drawings, undefined, manual, guide]

  return {
    toolId: "D10.3",
    cycle: 1,
    state,
    day: 200,
    payload: {
      compiledBy: "Fiifi Acquah",
      // The compilation can't be in the future: the seed's day, or today
      // while the clock is still before it.
      compilationDate: [
        "2027-07-29",
        new Date().toISOString().slice(0, 10),
      ].sort()[0]!,
      deliveryMethod: "Secure USB and cloud link",
      deliverables: deliverables.map(({ description }, index) => ({
        sn: `2.${index + 1}`,
        description,
        ...(files[index] && { file: `file:${files[index].id}` }),
        included: YES,
        verification: VERIFIED,
      })),
      cadExcluded: YES,
      financeExcluded: YES,
      ready: YES,
      ...(state === "locked" && {
        leSignature: {
          signedBy: "role:LE",
          signedAt: "2027-07-30T09:00:00.000Z",
        },
        heSignature: {
          signedBy: "role:HE",
          signedAt: "2027-07-31T09:00:00.000Z",
        },
      }),
    },
  }
}

// D10.4 as CR submitted it: every server and PDM step passed and the vault
// closed, waiting on the Head of Engineering.
function vaultLock(state: "submitted" | "locked"): SeedRecord {
  return {
    toolId: "D10.4",
    cycle: 1,
    state,
    day: 205,
    payload: {
      itAdmin: staffWith("IT/Admin").name,
      // Executed on the seed's day, or today while the clock is before it.
      dateExecuted: [
        "2027-08-03",
        new Date().toISOString().slice(0, 10),
      ].sort()[0]!,
      checks: vaultChecks.map((row) => ({ ...row, status: PASS })),
      localCopiesDeleted: YES,
      vaultClosed: YES,
      ...(state === "locked" && {
        heSignature: {
          signedBy: "role:HE",
          signedAt: "2027-08-04T09:00:00.000Z",
        },
      }),
    },
  }
}

// D10.5 as the PM submitted it: two parts for the library, both saved, and
// one failure from the project's NCRs, waiting on the Head of Engineering;
// locked, signed by the HE.
function lessonsLearned(state: "submitted" | "locked"): SeedRecord {
  return {
    toolId: "D10.5",
    cycle: 1,
    state,
    day: 210,
    payload: {
      leadEngineer: staffWith("LE").name,
      // Reviewed on the seed's day, or today while the clock is before it.
      reviewDate: [
        "2027-08-06",
        new Date().toISOString().slice(0, 10),
      ].sort()[0]!,
      teamMembers: [
        staffWith("LE").name,
        staffWith("AE").name,
        staffWith("QA").name,
      ].join(", "),
      assets: [
        {
          component: "Heavy Duty Conveyor Roller",
          reason:
            "Standardized bearing fit; can be used on future agricultural lines",
          partNumber: "IMHO-LIB-RLL-001",
          saved: YES,
        },
        {
          component: "VFD Control Panel Layout",
          reason: "Clean IP65 layout; easily scalable",
          partNumber: "IMHO-LIB-PNL-004",
          saved: YES,
        },
      ],
      failures: [
        {
          wentWrong: "Motor didn't fit the mounting bracket",
          rootCause:
            "The sourced motor brand was changed in D7 without updating the CAD",
          improvement: "Mandate a D7 to D5 feedback loop before a PO is issued",
        },
      ],
      transferred: YES,
      ...(state === "locked" && {
        heSignature: {
          signedBy: "role:HE",
          signedAt: "2027-08-07T09:00:00.000Z",
        },
      }),
    },
  }
}

// The day D11.1 dispatched the machine: the seed's day, or today while the
// clock is before it.
function dispatchDay() {
  return ["2027-08-08", new Date().toISOString().slice(0, 10)].sort()[0]!
}

// The driver's drawn signature on D11.1, given on the LO's screen.
const driverSignature = photo("d11-1-driver-signature.png")

// D11.1 as the LO filled it in, every item loaded, with the driver's drawn
// signature given on the LO's screen: it waits for the LO to sign as the
// dispatcher, which locks it; locked, the LO signed.
function dispatchWaybill(state: "driverSigned" | "locked"): SeedRecord {
  const dispatched = dispatchDay()

  return {
    toolId: "D11.1",
    cycle: 1,
    state: state === "driverSigned" ? "draft" : state,
    day: 212,
    payload: {
      dispatchOfficer: staffWith("LO").name,
      dispatchDate: dispatched,
      dispatchTime: "07:30",
      targetDate: "2027-08-20",
      deliveryAddress: "Plot 12, Kumasi Industrial Area",
      siteContact: "Abena Owusu, 0244318075",
      transportCompany: "IMHOGEN Internal",
      driverName: "Kwame Asante",
      driverPhone: "0201234567",
      vehicleRegistration: "AS-1234-24",
      vehicleType: "3-Ton Flatbed",
      cargo: [
        {
          item: "Main Machine Assembly",
          quantity: 1,
          packaging: "Palletized, Ratchet Strapped, Weather-wrapped",
          loaded: YES,
        },
        {
          item: "Spare Parts Box (Ref D10.3)",
          quantity: 1,
          packaging: "Sealed Crate",
          loaded: YES,
        },
        {
          item: "Physical Document Packet (Manuals)",
          quantity: 1,
          packaging: "Weatherproof Pouch zip-tied to frame",
          loaded: YES,
        },
      ],
      driverSignature: {
        signedBy: "Kwame Asante",
        signedAt: `${dispatched}T07:20:00.000Z`,
        drawing: `file:${driverSignature.id}`,
        heldBy: "role:LO",
      },
      ...(state === "locked" && {
        dispatcherSignature: {
          signedBy: "role:LO",
          signedAt: `${dispatched}T07:40:00.000Z`,
        },
      }),
    },
  }
}

// D11.2 as the IO filled it in, the machine arrived the afternoon it left:
// the paint scratched by a strap, waiting on its touch-up, so it can't be
// submitted yet; submitted, the touch-up done and the point set back to
// Intact with what happened kept, waiting on the QA; locked, the QA signed.
function postTransitInspection(
  state: "damaged" | "submitted" | "locked"
): SeedRecord {
  const scratch = {
    description: "Scratch on the left panel from a strap",
    action: "Touch-up paint on site",
  }

  return {
    toolId: "D11.2",
    cycle: 1,
    state: state === "damaged" ? "draft" : state,
    day: 213,
    payload: {
      fieldEngineer: staffWith("LFE").name,
      arrivalDate: dispatchDay(),
      arrivalTime: "15:00",
      damage: inspectionPoints.map((point, index) => ({
        point,
        status: index === 1 && state === "damaged" ? DAMAGED : INTACT,
        ...(index === 1 && scratch),
      })),
      allComponents: YES,
      clearedToMove: state === "damaged" ? NO : YES,
      ...(state === "locked" && {
        qaSignature: {
          signedBy: "role:QA",
          signedAt: `${dispatchDay()}T16:30:00.000Z`,
        },
      }),
    },
  }
}

// The two operators' drawn signatures on D11.3, given on the Field
// Engineer's screen.
const operatorSignatures = [
  photo("d11-3-operator-1.png"),
  photo("d11-3-operator-2.png"),
]

// D11.3 as the Field Engineer submitted it the evening the machine arrived
// and the QA cleared it: the sheet's four features shown, and two operators
// trained, each signed on the Field Engineer's screen. It waits on the
// client; locked, the client acknowledged every feature and signed.
function siteAcceptance(
  state: "submitted" | "locked" = "submitted"
): SeedRecord {
  const shown = dispatchDay()

  const notes = [
    "Demonstrated using the main breaker",
    "Client loaded a sample cut of beef",
    "Tested the E-stop while running; passed",
    "Showed the grease nipples and blade guard",
  ]

  const operators = [
    ["Kojo Mensah", "Machine Operator"],
    ["Akua Boateng", "Line Supervisor"],
  ] as const

  return {
    toolId: "D11.3",
    cycle: 1,
    state,
    day: 214,
    payload: {
      leadEngineer: staffWith("LFE").name,
      walkthroughDate: shown,
      clientRepresentative: "Abena Owusu",
      walkthrough: walkthroughFeatures.map((feature, index) => ({
        feature,
        notes: notes[index]!,
      })),
      operators: operators.map(([name, title], index) => ({
        operatorName: name,
        jobTitle: title,
        training: COMPLETED,
        operatorSignature: {
          signedBy: name,
          signedAt: `${shown}T17:${10 + index * 5}:00.000Z`,
          drawing: `file:${operatorSignatures[index]!.id}`,
          heldBy: "role:LFE",
        },
        trainingDate: shown,
      })),
      ...(state === "locked" && {
        acknowledgements: walkthroughFeatures.map((_, index) => ({
          sn: `2.${index + 1}`,
          acknowledged: YES,
        })),
        satisfied: YES,
        clientSignature: {
          signedBy: "role:Client",
          signedAt: `${shown}T18:00:00.000Z`,
        },
      }),
    },
  }
}

// D11.4 as the LO submitted it the day after the client accepted the
// machine: the PM, the client's contact and D11.1's address as it starts,
// and the sheet's terms. It waits on the client; signed by the client, it
// waits on the HE's countersignature; locked, the HE countersigned and the
// machine is handed over.
function handoverCertificate(
  state: "submitted" | "clientSigned" | "locked"
): SeedRecord {
  const delivered = dispatchDay()

  return {
    toolId: "D11.4",
    cycle: 1,
    state: state === "locked" ? "locked" : "submitted",
    day: 215,
    payload: {
      deliveryDate: delivered,
      leadPm: staffWith("PM").name,
      signatory: "Abena Owusu",
      installationSite: "Plot 12, Kumasi Industrial Area",
      ...Object.fromEntries(
        handoverTermKeys.map((key, index) => [key, handoverTerms[index]!])
      ),
      ...(state !== "submitted" && {
        clientSignature: {
          signedBy: "role:Client",
          signedAt: `${delivered}T19:00:00.000Z`,
        },
      }),
      ...(state === "locked" && {
        heSignature: {
          signedBy: "role:HE",
          signedAt: `${delivered}T19:30:00.000Z`,
        },
      }),
    },
  }
}

// The contract as D3.2 holds it, what it shows received and the balance
// left: Tier 1's GHS 94,400.00 less GHS 81,184.00, and Tier 3's
// GHS 60,000.00 less GHS 27,600.00.
const contractFigures = {
  Tier_1: { value: 94400, received: 81184 },
  Tier_3: { value: 60000, received: 27600 },
} as const

// D11.5 as the FO submitted it once the machine was handed over: the
// contract value as D3.2 holds it, less what D3.2 shows received. It waits
// on the HE's signature; locked, the HE signed and final billing is
// authorized.
function finalBilling(
  state: "submitted" | "locked" = "submitted",
  track: keyof typeof contractFigures = "Tier_1"
): SeedRecord {
  const { value, received } = contractFigures[track]

  return {
    toolId: "D11.5",
    cycle: 1,
    state,
    day: 216,
    payload: {
      projectManager: staffWith("PM").name,
      noticeDate: dispatchDay(),
      contractValue: value,
      paymentsReceived: ghs(received),
      outstandingBalance: ghs(value - received),
      handoverVerified: YES,
      invoiceAuthorized: YES,
      paymentTerms: "Net 15 Days",
      phaseClosed: YES,
      ...(state === "locked" && {
        heSignature: {
          signedBy: "role:HE",
          signedAt: `${dispatchDay()}T20:00:00.000Z`,
        },
      }),
    },
  }
}

// D11.1 locked for a machine still on the road: it left six days ago, both
// signatures given that morning, and was due two days ago, and nothing has
// arrived.
function lateWaybill(): SeedRecord {
  const waybill = dispatchWaybill("locked")

  const daysAgo = (days: number) =>
    new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)

  const left = daysAgo(6)

  const signedOn = (signature: JsonValue | undefined, time: string) => ({
    ...z.record(z.string(), z.json()).catch({}).parse(signature),
    signedAt: `${left}T${time}:00.000Z`,
  })

  return {
    ...waybill,
    payload: {
      ...waybill.payload,
      dispatchDate: left,
      targetDate: daysAgo(2),
      driverSignature: signedOn(waybill.payload.driverSignature, "07:20"),
      dispatcherSignature: signedOn(
        waybill.payload.dispatcherSignature,
        "07:40"
      ),
    },
  }
}

// D12.1 as the LFE submitted it: the training a week after the machine
// was handed over, at D11.1's address, the sheet's four modules with their
// times and what to prepare, and the client's agreement. It waits on the
// PM's signature.
function trainingSyllabus(
  state: "submitted" | "locked" = "submitted"
): SeedRecord {
  const durations = ["30 Mins", "45 Mins", "60 Mins", "30 Mins"]

  const preparations = [
    "Ensure machine is powered off",
    "None",
    "Client provides sample raw materials",
    "Have grease gun and rags ready",
  ]

  return {
    toolId: "D12.1",
    cycle: 1,
    state,
    day: 217,
    payload: {
      leadTrainer: staffWith("LFE").name,
      scheduledDate: state === "locked" ? trainingDay() : weekAhead(),
      siteLocation: "Plot 12, Kumasi Industrial Area",
      audience: "Machine Operators & Floor Managers",
      modules: trainingModules.map(({ module, topics }, index) => ({
        module,
        topics,
        duration: durations[index]!,
        preparation: preparations[index]!,
      })),
      clientAgreed: YES,
      ...(state === "locked" && {
        pmSignature: {
          signedBy: "role:PM",
          signedAt: `${dispatchDay()}T21:00:00.000Z`,
        },
      }),
    },
  }
}

// A week from the seed's run, when the submitted training is booked.
function weekAhead() {
  return new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)
}

// The day the locked training was given and the operators assessed: the
// day D11.3 handed the machine over, so never before it.
function trainingDay() {
  return dispatchDay()
}

// D12.2 for each operator D11.3 trained: Kojo Mensah passed every task,
// both he and the client's manager signed on the LFE's screen, and the LFE
// submitted, which locked it; Akua Boateng's is a draft, waiting on a
// retrained cycle.
function competencyAssessments(): SeedRecord[] {
  const day = trainingDay()

  const observations = [
    "Correctly engaged main breaker and cleared faults.",
    "Loaded and ran a full cycle without help.",
    "Successfully located and engaged E-Stop.",
    "Pointed out all main bearings.",
  ]

  const tasks = (initials: string, retrain?: number) =>
    competencyTasks.map(({ task }, index) => ({
      task,
      observation:
        index === retrain
          ? "Hesitated on clamping mechanism; to run another cycle."
          : observations[index]!,
      status: index === retrain ? NEEDS_RETRAINING : TASK_PASS,
      initials,
    }))

  const assessed = (operator: string, jobTitle: string) => ({
    evaluatingEngineer: staffWith("LFE").name,
    evaluationDate: day,
    operator,
    operatorName: operator,
    jobTitle,
  })

  return [
    {
      toolId: "D12.2",
      cycle: 1,
      state: "locked",
      day: 218,
      payload: {
        ...assessed("Kojo Mensah", "Machine Operator"),
        tasks: tasks("KM"),
        operatorSignature: {
          signedBy: "Kojo Mensah",
          signedAt: `${day}T11:00:00.000Z`,
          drawing: `file:${operatorSignatures[0]!.id}`,
          heldBy: "role:LFE",
        },
        managerSignature: {
          signedBy: client.name,
          signedAt: `${day}T11:10:00.000Z`,
          drawing: `file:${driverSignature.id}`,
          heldBy: "role:LFE",
        },
      },
    },
    {
      toolId: "D12.2",
      cycle: 2,
      state: "draft",
      day: 218,
      payload: {
        ...assessed("Akua Boateng", "Line Supervisor"),
        tasks: tasks("AB", 1),
      },
    },
  ]
}

// MDS.1.3 as MKT submitted it: waiting on the LE R&D Lead signature.
function visualContentManifest(): SeedRecord {
  return {
    toolId: "MDS.1.3",
    cycle: 1,
    state: "submitted",
    day: 247,
    payload: {
      imageAssets: [
        {
          sn: "1.1",
          assetName: "Shredder_Hero_Render",
          assetType: "3D Render",
          fileLink:
            "https://placehold.co/1200x800.png?text=Shredder+Hero+Render",
          description: "Isometric view showing industrial hopper setup.",
        },
        {
          sn: "1.2",
          assetName: "Workshop_Assembly_Photo",
          assetType: "Photo",
          fileLink: "https://placehold.co/1200x800.jpg?text=Workshop+Assembly",
          description: "Assembly team installing the shredder frame.",
        },
        {
          sn: "1.3",
          assetName: "",
          assetType: "",
          fileLink: "",
          description: "",
        },
      ],
      videoAssets: [
        {
          sn: "2.1",
          assetName: "Throughput_Test_Video",
          duration: 15,
          fileLink:
            "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
          purpose: "Demonstrating industrial safety compliance.",
        },
        { sn: "2.2", assetName: "", duration: "", fileLink: "", purpose: "" },
      ],
      watermarkApplied: "Yes",
      safetyViolations: "No",
      assetsCleared: "Yes",
    },
  }
}

// MDS.1.1 as MKT submitted it: waiting on the LE R&D Lead signature.
function contentFeed(): SeedRecord {
  return {
    toolId: "MDS.1.1",
    cycle: 1,
    state: "submitted",
    day: 245,
    payload: {
      inputsOutputs: [
        {
          sn: "1.1",
          category: "Materials",
          clientInput: "Bulk paper and plastic waste",
          output: "Industrial shredder machine",
          impact: "500kg/day waste-to-value",
        },
        {
          sn: "1.2",
          category: "Energy",
          clientInput: "N/A",
          output: "N/A",
          impact: "N/A",
        },
        {
          sn: "1.3",
          category: "Information",
          clientInput: "N/A",
          output: "N/A",
          impact: "N/A",
        },
      ],
      processStory: [
        {
          processMilestone: "Concept Synthesis",
          whatWeDid: "Mapped client requirements into a validated concept.",
        },
        {
          processMilestone: "Fabrication",
          whatWeDid: "Built and inspected the machine to spec.",
        },
        {
          processMilestone: "Testing",
          whatWeDid: "Validated throughput and safety in FAT.",
        },
      ],
      channels: [
        {
          targetChannel: "Website",
          selection: "Yes",
          message: "https://imhogen.com/services/product",
          objective: "Force fill 'Product Dev' Form",
        },
        {
          targetChannel: "Social Media",
          selection: "No",
          message: "LinkedIn / Instagram / FB",
          objective: "Showcase 'Process' and 'Output'",
        },
        {
          targetChannel: "Conferences",
          selection: "No",
          message: "Technical Poster / Video",
          objective: "Establish IMHOGEN as Ghana's R&D hub",
        },
      ],
    },
  }
}

// D12.5 as FO submitted it: all lines Done, waiting on PM.
function projectLedgerClosure(): SeedRecord {
  return {
    toolId: "D12.5",
    cycle: 1,
    state: "submitted",
    day: 240,
    payload: {
      projectManager: staffWith("PM").name,
      closureDate: "2027-09-01",
      maintenanceOptIn: "No",
      maintenanceReminderDate: "2028-03-01",
      checklist: [
        {
          department: "Finance",
          requiredAction:
            "Confirm Final Invoice has been paid in full and reconciled.",
          verifiedBy: staffWith("FO").name,
          status: "Done",
        },
        {
          department: "Engineering",
          requiredAction:
            "Confirm the archive is locked and lessons are extracted (D10.4 and D10.5 locked).",
          verifiedBy: staffWith("LE").name,
          status: "Done",
        },
        {
          department: "Client Relations",
          requiredAction:
            "Confirm the client received the support-closure email.",
          verifiedBy: staffWith("CR").name,
          status: "Done",
        },
        {
          department: "Operations",
          requiredAction:
            "Confirm every support ticket is resolved (D12.3 locked).",
          verifiedBy: staffWith("PM").name,
          status: "Done",
        },
      ],
    },
  }
}

// D12.4 as QA submitted it: one failed row with notes, waiting on LE.
function finalOperationalAudit(): SeedRecord {
  return {
    toolId: "D12.4",
    cycle: 1,
    state: "submitted",
    day: 230,
    payload: {
      auditingEngineer: staffWith("QA").name,
      auditDate: "2026-12-15",
      auditFormat: "On-Site",
      clientRepresentative: "Akua Mensah",
      performance: [
        {
          specification: "Throughput: 500 kg/h",
          actualPerformance: "480 kg/h",
          status: "Fail",
          notes:
            "Output drops under continuous load; belt slips after 20 minutes.",
        },
        {
          specification: "Power draw: 3 kW",
          actualPerformance: "2.8 kW",
          status: "Pass",
          notes: "",
        },
      ],
      wearInspection: [
        {
          area: "Operator Comfort / Usability",
          observation: "Controls reachable and labelled.",
          actionRequired: "None",
        },
        {
          area: "Visible Wear & Tear (30 Days)",
          observation: "Minor belt wear at drive roller.",
          actionRequired: "Tension belt and inspect at next service.",
        },
        {
          area: "Maintenance Compliance",
          observation: "Daily cleaning log maintained.",
          actionRequired: "None",
        },
      ],
      performingOptimally: "No",
    },
  }
}

// D12.3 as the PM keeps it through the support window: ten days in, one
// ticket resolved and one pending; or in the window's last 7 days, every
// ticket resolved and the tracker ready to close. Dated from today, so the
// window is always where it says.
function supportTracker(stage: "open" | "final"): SeedRecord {
  const daysAgo = (days: number) =>
    new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)

  const start = daysAgo(stage === "open" ? 10 : 25)

  const belt = {
    dateReported: daysAgo(stage === "open" ? 8 : 22),
    description: "Blade stops mid-cycle when slicing frozen cuts.",
    diagnosis: "Overload relay set below the motor's rated current.",
    resolution: "Reset the relay to 4.2 A by phone with the operator.",
    status: RESOLVED,
    dateClosed: daysAgo(stage === "open" ? 7 : 21),
  }

  const guard = {
    dateReported: daysAgo(stage === "open" ? 2 : 12),
    description: "Blade guard rattles at full speed.",
    ...(stage === "final" && {
      diagnosis: "Two guard fixing screws worked loose in transport.",
      resolution: "Operator tightened the screws with the supplied key.",
      dateClosed: daysAgo(11),
    }),
    status: stage === "open" ? TICKET_PENDING : RESOLVED,
  }

  return {
    toolId: SUPPORT_TRACKER,
    cycle: 1,
    state: "draft",
    day: 220,
    payload: {
      windowStart: start,
      clientContact: `${client.name}, ${client.phone}`,
      supportLead: staffWith("PM").name,
      tickets: [belt, guard],
      ...(stage === "final" && { escalationCheck: "No" }),
    },
  }
}

// D10.6 as CR submitted it: the machine dispatched on D11.1's waybill, the
// package sent and the files vaulted, the contract value as D3.2 holds it
// and the warranty from the target delivery date, with the balance as
// submitting works it out: the contract less what D3.2 shows cleared. It
// waits on the LO; locked, the LO and then the PM signed, and the project
// is handed over.
function handoverNotice(
  state: "submitted" | "locked",
  track: keyof typeof contractFigures = "Tier_1"
): SeedRecord {
  const { value, received } = contractFigures[track]

  return {
    toolId: "D10.6",
    cycle: 1,
    state,
    day: 214,
    payload: {
      projectManager: staffWith("PM").name,
      // Handed over on the seed's day, or today while the clock is before it.
      handoverDate: [
        "2027-08-10",
        new Date().toISOString().slice(0, 10),
      ].sort()[0]!,
      closure: [
        { task: handoverChecks[0], status: YES },
        {
          task: handoverChecks[1],
          status: YES,
          reference: "Email to the client, 12 Aug 2027",
        },
        { task: handoverChecks[2], status: YES, reference: VAULT_VERIFIED },
      ],
      finalContractValue: value,
      outstandingBalance: ghs(value - received),
      warrantyStart: "2027-08-20",
      warrantyEnd: "2028-08-20",
      actionRequired:
        "Issue Final Milestone Invoice and schedule Client Training Session",
      engineeringClosed: YES,
      ...(state === "locked" && {
        loSignature: {
          signedBy: "role:LO",
          signedAt: "2027-08-11T09:00:00.000Z",
        },
        pmSignature: {
          signedBy: "role:PM",
          signedAt: "2027-08-12T09:00:00.000Z",
        },
      }),
    },
  }
}

// The running count the seeded NCRs' numbers take, kept past them as the
// orders' is, so the next NCR raised takes the number after.
export const seededNcr = { period: "26", value: 1 }

// D9.5's NCR, as the app raised it from the failed line of a locked run:
// D9.2's weld spatter, or D9.4's base frame bending past its maximum.
// Submitted, the QA gave it MAJOR with the red tag on; locked, the LE gave
// the root cause, decided REWORK routed to a D9.6 and signed.
function ncr(
  from: "D9.2" | "D9.3" | "D9.4",
  state: "draft" | "submitted" | "locked",
  decision = NCR_REWORK
): SeedRecord {
  const line =
    from === "D9.3"
      ? {
          day: 185,
          dateRaised: "2027-07-04",
          phase: "D9.3 Dimensional Audit Report",
          failedRef: "D9.3 · Run 1 · Item 2.2",
          item: "Hopper Mouth Width",
          description: "Measured 422.5 mm, 420 ± 1.0 allowed",
        }
      : from === "D9.2"
        ? {
            day: 184,
            dateRaised: "2027-07-03",
            phase: "D9.2 Visual Inspection Log",
            failedRef: "D9.2 · Run 1 · Item 2.2",
            item: "Weld Spatter & Slag Removal",
            description:
              "Defect at Underside of the hopper weld seam; severity Med; corrective action: Chip and grind the spatter smooth",
          }
        : {
            day: 186,
            dateRaised: "2027-07-05",
            phase: "D9.4 Load & Function Test Report",
            failedRef: "D9.4 · Run 1 · Item 3.1",
            item: "Main Base Frame",
            description:
              "Deflected 0.8 mm under 500 kg static load, 0.5 mm allowed",
          }

  const { day, ...raised } = line

  const started: JsonObject = {
    ...raised,
    ncrNumber: formatNumber(sequences.ncr, seededNcr.period, 1),
    raisedBy: "Mavis Hammond",
    failedTool: from,
    failedCycle: 1,
    failedLine: from === "D9.4" ? `3|${raised.item}` : `2|${raised.item}`,
  }

  if (state === "draft") {
    return { toolId: "D9.5", cycle: 1, state, day, payload: started }
  }

  const submitted: JsonObject = {
    ...started,
    severity: MAJOR,
    redTag: "Yes",
  }

  return {
    toolId: "D9.5",
    cycle: 1,
    state,
    day,
    payload:
      state === "submitted"
        ? submitted
        : {
            ...submitted,
            ...(decision === USE_AS_IS
              ? {
                  rootCause:
                    "Spatter left on a seam out of sight, away from the meat",
                  decision,
                  routed: "No",
                }
              : {
                  rootCause:
                    "The base frame's cross member was cut from 2 mm tube, not the 3 mm the drawing gives",
                  decision,
                  routed: "Yes",
                }),
            leSignature: {
              signedBy: "role:LE",
              signedAt: "2027-07-06T10:00:00.000Z",
            },
          },
  }
}

// D9.6's rework order for the NCR on D9.4's base frame, as the app started
// it when that NCR locked as REWORK. Submitted, the WS gave the work, tools
// and time, the day it was done and the technician, signed off and answered
// 4.0 Yes; tagged, the QA signed the red tag off too; locked, the LE
// approved it, which started D9.4's Run 2.
function rework(
  state: "draft" | "submitted" | "tagged" | "locked"
): SeedRecord {
  const started: JsonObject = {
    ncrNumber: formatNumber(sequences.ncr, seededNcr.period, 1),
    ncrCycle: 1,
    issuedBy: "Kojo Antwi",
    dateIssued: "2027-07-06",
    action: `${NCR_REWORK}: The base frame's cross member was cut from 2 mm tube, not the 3 mm the drawing gives`,
  }

  if (state === "draft") {
    return { toolId: "D9.6", cycle: 1, state, day: 187, payload: started }
  }

  const submitted: JsonObject = {
    ...started,
    supervisor: "Daniel Amoako",
    action:
      "Cut a new cross member from 3 mm tube and weld it in place of the 2 mm one",
    tools: "Band saw, MIG welder, 3 mm square tube",
    hours: 4,
    completedOn: "2027-07-07",
    technician: "Joseph Kuffour",
    wsSignature: {
      signedBy: "role:WS",
      signedAt: "2027-07-07T16:00:00.000Z",
    },
    readyForTesting: "Yes",
  }

  const tagged: JsonObject = {
    ...submitted,
    redTagRemoved: {
      signedBy: "role:QA",
      signedAt: "2027-07-08T08:00:00.000Z",
    },
  }

  return {
    toolId: "D9.6",
    cycle: 1,
    state: state === "locked" ? "locked" : "submitted",
    day: 188,
    payload:
      state === "submitted"
        ? submitted
        : state === "tagged"
          ? tagged
          : {
              ...tagged,
              leSignature: {
                signedBy: "role:LE",
                signedAt: "2027-07-08T10:00:00.000Z",
              },
            },
  }
}

// The same record for the next day's shift, 22 Jun 2027, as its second.
function nextShift(record: SeedRecord): SeedRecord {
  return {
    ...record,
    cycle: 2,
    day: record.day + 1,
    payload: z
      .record(z.string(), z.json())
      .parse(
        JSON.parse(
          JSON.stringify(record.payload).replaceAll("2027-06-21", "2027-06-22")
        )
      ),
  }
}

// The running count the seeded RFQs' numbers take, kept past them as the
// invoice's is, so the next RFQ raised takes the number after.
export const seededRfq = { period: "26", value: 3 }

// D7.3's three RFQs for D7.2's raw materials, one per steel supplier, each
// signed by the PO, which locked it, ready to send.
function signedRfqs(): SeedRecord[] {
  const vendors = [
    [
      "Kumasi Steel Works",
      "Yaw Boateng",
      "Suame Magazine, Kumasi",
      "024 555 0101",
    ],
    [
      "Tema Metals Ltd",
      "Efua Owusu",
      "Heavy Industrial Area, Tema",
      "030 555 0102",
    ],
    [
      "Accra Steel Supply",
      "Kwesi Darko",
      "Spintex Road, Accra",
      "020 555 0103",
    ],
  ] as const

  return vendors.map(
    ([vendorName, contactPerson, vendorAddress, contactNumber], index) => ({
      toolId: "D7.3",
      cycle: index + 1,
      state: "locked",
      day: 158,
      payload: payloadOf({
        category: "Raw Materials (Steel, Plastics)",
        rfqNumber: formatNumber(sequences.rfq, seededRfq.period, index + 1),
        quoteDeadline: "2027-06-04",
        deliveryLocation: "IMHOGEN HQ, Kumasi",
        requiredDate: "2027-06-15",
        vendorName,
        contactPerson,
        vendorAddress,
        contactNumber,
        items: [
          {
            part: "RM-001: Main Frame Tubing",
            description:
              "Main Frame Tubing - Stainless Steel 304 - 40mm x 40mm x 2mm",
            quantity: 12,
            uom: "Meters",
          },
          {
            part: "RM-002: Hopper Sheet",
            description:
              "Hopper Sheet - Stainless Steel 304 - 1250mm x 2500mm x 1.5mm",
            quantity: 2,
            uom: "Sheets",
          },
        ],
        terms: standardTerms.map((term) => ({ term })),
        sentToVendors: "Yes",
        poSignature: {
          signedBy: "role:PO",
          signedAt: `2027-05-29T${String(9 + index).padStart(2, "0")}:00:00.000Z`,
        },
      }),
    })
  )
}

// D6.11 as the PM signed it the day after D6.10 locked: every task Done,
// the fabrication start and budget set, and both answers Yes.
function stageD611() {
  return payloadOf({
    tasks: closingTasks.map((row) => ({ ...row, status: "Done" })),
    fabricationStart: "2027-06-07",
    shopFloorBudget: 85000,
    handedOver: "Yes",
    phaseClosed: "Yes",
    pmSignature: { signedBy: "role:PM", signedAt: "2027-05-20T00:30:00.000Z" },
  })
}

// D6.4 as the client signed it two days after D6.3 locked: the
// sheet's sample request and a second, lower one.
function stageD64() {
  return payloadOf({
    signatory: client.name,
    requests: [
      {
        module: "Heating Chamber",
        change: "Increase chamber volume by 15%",
        reason: "Need higher throughput per batch",
        priority: "High",
      },
      {
        module: "User Interface",
        change: "Add a physical start and stop pair beside the touch screen",
        reason: "Operators wear gloves on the line",
        priority: "Med",
      },
    ],
    clientSignature: {
      signedBy: "role:Client",
      signedAt: "2027-04-27T10:00:00.000Z",
    },
  })
}

function stageD63() {
  const pm = staffWith("PM")

  return payloadOf({
    actualDate: "2027-04-20",
    leadPresenter: pm.name,
    clientAttendees: client.name,
    noteTaker: pm.name,
    comments: [
      {
        module: "Main Chassis",
        comment: '"Looks too bulky. Can we reduce the footprint?"',
        response:
          "Explained that reducing footprint compromises motor stability. Client understood.",
      },
      {
        module: "User Interface",
        comment: '"We need physical buttons, not just a touch screen."',
        response: "Agreed to add a physical start and stop pair.",
      },
    ],
    impression: "Minor Tweaks Needed",
    showstoppers: "No",
    closure: closureTasks.map((task) => ({
      task,
      assignee: closureAssignee,
      status: "Done",
    })),
    pmSignature: { signedBy: "role:PM", signedAt: "2027-04-20T14:00:00.000Z" },
  })
}

function stageD62(projectName: string) {
  const when = "Tue 20 Apr 2027, 10:00 GMT"
  const pm = staffWith("PM").name

  return payloadOf({
    proposedDate: "2027-04-20",
    meetingTime: "10:00",
    platform: "HQ / Google Meet",
    leadPresenter: pm,
    clientAttendees: client.name,
    script: fillText(
      presentationScriptFor({
        clientName: client.organisation,
        projectName,
        pmName: pm,
      }),
      { [MEETING_WHEN]: when }
    ),
    inviteAccepted: "Yes",
    deckReady: "Yes",
    inviteSentAt: "2027-04-19T09:00:00.000Z",
    inviteSequence: 0,
    inviteDigest: "seed",
    inviteWhen: when,
  })
}

function stageD653() {
  const components = [
    ["Frame Assembly", "High", "Done"],
    ["Base Frame", "High", "Done"],
    ["Worktable", "Med", "Done"],
    ["Slice Thickness Adjustment Assembly", "Med", "N/A"],
    ["Guide Rail (2x)", "Low", "N/A"],
  ] as const

  return payloadOf({
    components: components.map(([componentName, priority, sheetMetal]) => ({
      componentName,
      assignee: "Fiifi Acquah",
      priority,
      representation: "Done",
      presentation: "Done",
      sheetMetal,
      placement: "Done",
      bom: "Done",
      dimensions: "Done",
      notes: "Done",
      qaReviewer: "Nii Lamptey",
    })),
  })
}

// RND.D1.1 as the AE leaves it ready to submit: the sheet's 4K GPU set-up
// and D6.5.2's five items through every KeyShot stage, then the five
// starting rows nobody wrote in, their stages still Pending. Locked, it
// holds only the five written rows, as submitting leaves it.
function stageRndD11(locked = false) {
  const components = [
    ["Frame Assembly", "High", "Complete"],
    ["Base Frame", "High", "Complete"],
    ["Worktable", "Med", "Ready for Render"],
    ["Slice Thickness Adjustment Assembly", "Med", "Ready for Render"],
    ["Guide Rail (2x)", "Low", "Ready for Render"],
  ] as const

  const stages = [
    "cadPrep",
    "sceneSetup",
    "materialMapping",
    "studioLighting",
    "cameraFraming",
  ]

  return payloadOf({
    baseWidth: 3840,
    baseHeight: 2160,
    coreEngine: "GPU / CUDA",
    targetSamples: 256,
    components: [
      ...components.map(([componentName, priority, renderStatus]) => ({
        componentName,
        assignee: "Fiifi Acquah",
        priority,
        ...Object.fromEntries(stages.map((key) => [key, "Done"])),
        renderStatus,
      })),
      ...Array.from({ length: locked ? 0 : 5 }, () =>
        Object.fromEntries(stages.map((key) => [key, "Pending"]))
      ),
    ],
  })
}

// RND.D1.2 as the LE leaves it after a first check: three gates passed, the
// lens and the test patch not, each with what is wrong and what to fix. Once
// `locked`, every gate passed and the release stamped.
function stageRndD12(locked = false) {
  if (locked) {
    return payloadOf({
      gates: qualityGates.map(([sn, gate, threshold]): JsonObject => ({
        sn,
        gate,
        threshold,
        status: "TRUE",
      })),
      verifiedSignals: 5,
      release: "Release approved",
      token: "RND-PASS-20270108-4821",
    })
  }

  const notes = new Map([
    [
      "1.3",
      [
        "Camera 2 is set to a 35mm lens; the frame edges bow",
        "Lock every camera between 50mm and 85mm and re-frame",
      ],
    ],
    [
      "1.4",
      [
        "Noise left in the shadow under the worktable at 256 samples",
        "Raise the region samples to 512 and run the test patch again",
      ],
    ],
  ])

  return payloadOf({
    gates: qualityGates.map(([sn, gate, threshold]): JsonObject => {
      const note = notes.get(sn)

      return note
        ? {
            sn,
            gate,
            threshold,
            status: "FALSE",
            variation: note[0],
            correctiveAction: note[1],
          }
        : { sn, gate, threshold, status: "TRUE" }
    }),
  })
}

// The two sample renders RND.D1.3 catalogues: a hero render as a PNG and an
// exploded view as a TIFF.
const renders = [
  photo("rnd-d1-3-frame-hero.png"),
  photo("rnd-d1-3-worktable-exploded.tiff"),
]

// RND.D1.3 as the AE submits it: a row per RND.D1.1 component, each render
// uploaded with its BIP source verified, and a second view of the Frame
// Assembly added.
function stageRndD13() {
  const [hero, exploded] = renders

  const asset = (
    componentName: string,
    assetType: string,
    cameraProfile: string,
    tiff: boolean
  ): JsonObject => ({
    componentName,
    assetType,
    cameraProfile,
    resolution: "3840x2160",
    fileFormat: tiff ? ".TIFF" : ".PNG",
    renderFile: `file:${(tiff ? exploded : hero)!.id}`,
    bipIntegrity: "Verified",
  })

  return payloadOf({
    projectShortCode: "MSL",
    variantCode: "ST",
    subsystemClass: "200",
    assets: [
      asset("Frame Assembly", "Hero Render", "Perspective 45° Front", false),
      asset("Base Frame", "Technical Blueprint", "Orthographic Top", false),
      asset("Worktable", "Exploded View", "Isometric Detail", true),
      asset(
        "Slice Thickness Adjustment Assembly",
        "Component Close-up",
        "Perspective Zoom",
        false
      ),
      asset("Guide Rail (2x)", "Component Close-up", "Side Elevation", false),
      asset(
        "Frame Assembly",
        "Configurator Pass",
        "Front Material Layer",
        true
      ),
    ],
  })
}

// Workbook 5's tools in the order they lock, each with its sample.

const designStages: [string, (name: string) => JsonObject][] = [
  ["P1.1", stageP11],
  ["P1.2", stageP12],
  ["P1.3", stageP13],
  ["P1.4", stageP14],
  ["P1.5", stageP15],
  ["P1.6", stageP16],
  ["P2.1", stageP21],
  ["P2.2", stageP22],
  ["P3a.1", stageP3a1],
  ["P3a.2", stageP3a2],
  ["P3a.3", stageP3a3],
  ["P3b.1", stageP3b1],
  ["P3b.2", stageP3b2],
  ["P3b.3", stageP3b3],
]

// How many of Workbook 5's tools are locked on a project where Workbook 4
// is done: every tool before a test project's own, P1.1 to P2.2 on the
// project whose P3a.1 is submitted, P1.1 to P3a.1 on the project whose
// P3a.2 is submitted, P1.1 to P3a.2 on the project whose P3a.3 is
// submitted, P1.1 to P3a.3 on the project whose P3b.1 is submitted, P1.1
// to P3b.1 on the project whose P3b.2 is submitted, P1.1 to P3b.2 on the
// project whose P3b.3 is submitted, and P1.1 to P3b.3 on the project whose
// P4.1a is submitted. Undefined anywhere else.
function designLocked(name: string) {
  const before = (toolId: string) =>
    designStages.findIndex(([each]) => each === toolId)

  if (name === DIAGRAM_SUBMITTED_PROJECT) {
    return before("P3a.1")
  }

  if (name === OPERATIONS_SUBMITTED_PROJECT) {
    return before("P3a.2")
  }

  if (name === DRAWING_SUBMITTED_PROJECT) {
    return before("P3a.3")
  }

  if (name === FUNCTIONS_SUBMITTED_PROJECT) {
    return before("P3b.1")
  }

  if (name === EVOKED_SUBMITTED_PROJECT) {
    return before("P3b.2")
  }

  if (name === FUNCTION_DIAGRAM_SUBMITTED_PROJECT) {
    return before("P3b.3")
  }

  if (name === MATRIX_SUBMITTED_PROJECT) {
    return designStages.length
  }

  if (name === EVOKED_MATRIX_SUBMITTED_PROJECT) {
    return designStages.length
  }

  if (name === CONCEPT_SYNTHESIS_SUBMITTED_PROJECT) {
    return designStages.length
  }

  if (name === EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT) {
    return designStages.length
  }

  if (name === BELIEVE_SUBMITTED_PROJECT) {
    return designStages.length
  }

  if (name === CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT) {
    return designStages.length
  }

  if (name === CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT) {
    return designStages.length
  }

  if (
    name === PRELIMINARY_LAYOUT_SUBMITTED_PROJECT ||
    name === DEFINITIVE_LAYOUT_SUBMITTED_PROJECT ||
    name === PART_SPECIFICATION_SUBMITTED_PROJECT
  ) {
    return designStages.length
  }

  if (name === CAD_PART_LIST_SUBMITTED_PROJECT) {
    return designStages.length
  }

  if (
    name === ASSEMBLY_TREE_SUBMITTED_PROJECT ||
    name === EDDMS_HUB_SUBMITTED_PROJECT ||
    name === STANDARD_COMPONENTS_SUBMITTED_PROJECT ||
    name === MASTER_MODEL_SUBMITTED_PROJECT ||
    name === DRAFTING_EXECUTION_SUBMITTED_PROJECT ||
    name === FINAL_QA_SUBMITTED_PROJECT ||
    name === DELIVERY_SENT_PROJECT ||
    name === PRESENTATION_SENT_PROJECT ||
    name === MINUTES_SIGNED_PROJECT ||
    name === FEEDBACK_SIGNED_PROJECT ||
    name === REVISION_LOG_SIGNED_PROJECT ||
    name === SCOPE_ASSESSMENT_SUBMITTED_PROJECT ||
    name === REVISION_TICKETS_SIGNED_PROJECT ||
    name === REVISED_TDP_SIGNED_PROJECT ||
    name === REVISION_QA_SENT_BACK_PROJECT ||
    name === REVISION_QA_SUBMITTED_PROJECT ||
    name === ACCEPTANCE_SENT_PROJECT ||
    name === ACCEPTANCE_REVISIONS_PROJECT ||
    name === PHASE_CLOSED_PROJECT ||
    name === BOM_SUBMITTED_PROJECT ||
    name === PROCUREMENT_SUBMITTED_PROJECT ||
    name === RFQS_SIGNED_PROJECT ||
    name === VENDOR_SELECTION_SUBMITTED_PROJECT ||
    name === PURCHASE_ORDER_SUBMITTED_PROJECT ||
    name === PURCHASE_ORDER_SIGNED_PROJECT ||
    name === INSPECTION_SUBMITTED_PROJECT ||
    name === INSPECTION_FOLLOW_UP_PROJECT ||
    name === LEDGER_SUBMITTED_PROJECT ||
    name === SHIFT_CHECKED_PROJECT ||
    name === BRIEFING_SIGNING_PROJECT ||
    name === WORK_ORDER_SUBMITTED_PROJECT ||
    name === BATCH_HELD_PROJECT ||
    name === TRAVELER_SUBMITTED_PROJECT ||
    name === INSPECTIONS_PROJECT ||
    name === COMPLETION_READY_PROJECT ||
    name === COMPLETION_SUBMITTED_PROJECT ||
    name === QA_PREP_PROJECT ||
    name === QA_LOCKED_PROJECT ||
    name === VISUAL_FAILED_PROJECT ||
    name === VISUAL_PASSED_PROJECT ||
    name === AUDIT_SUBMITTED_PROJECT ||
    name === AUDIT_PASSED_PROJECT ||
    name === LOAD_FAILED_PROJECT ||
    name === NCR_SUBMITTED_PROJECT ||
    name === NCR_DECIDED_PROJECT ||
    name === REWORK_SUBMITTED_PROJECT ||
    name === REWORK_TAGGED_PROJECT ||
    name === REWORK_APPROVED_PROJECT ||
    name === RELEASE_READY_PROJECT ||
    name === RELEASE_OPEN_PROJECT ||
    name === RELEASE_SUBMITTED_PROJECT ||
    name === RELEASE_LE_SIGNED_PROJECT ||
    name === DELIVERY_SUBMITTED_PROJECT ||
    name === DELIVERY_CLEARED_PROJECT ||
    name === testProjectName("Tier_1", "D10.1") ||
    name === AS_BUILT_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "D10.2") ||
    name === AUTHORING_OPEN_PROJECT ||
    name === AUTHORING_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "D10.3") ||
    name === PACKAGE_OPEN_PROJECT ||
    name === PACKAGE_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "D10.4") ||
    name === VAULT_OPEN_PROJECT ||
    name === VAULT_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "D10.5") ||
    name === LESSONS_OPEN_PROJECT ||
    name === LESSONS_SUBMITTED_PROJECT ||
    name === testProjectName("Tier_1", "D11.1") ||
    name === WAYBILL_OPEN_PROJECT ||
    name === WAYBILL_SIGNED_PROJECT ||
    name === TRANSIT_OPEN_PROJECT ||
    name === TRANSIT_SUBMITTED_PROJECT ||
    name === ACCEPTANCE_OPEN_PROJECT ||
    name === ACCEPTANCE_SUBMITTED_PROJECT ||
    name === CERTIFICATE_OPEN_PROJECT ||
    name === CERTIFICATE_CLIENT_PROJECT ||
    name === CERTIFICATE_HE_PROJECT ||
    name === BILLING_OPEN_PROJECT ||
    name === BILLING_SUBMITTED_PROJECT ||
    name === LATE_DELIVERY_PROJECT ||
    name === BILLED_PROJECT ||
    name === TRAINING_OPEN_PROJECT ||
    name === TRAINING_SUBMITTED_PROJECT ||
    name === COMPETENCY_PROJECT ||
    name === SUPPORT_OPEN_PROJECT ||
    name === SUPPORT_FINAL_PROJECT ||
    name === testProjectName("Tier_1", "D10.6") ||
    name === testProjectName("Tier_1", "D11.2") ||
    name === testProjectName("Tier_1", "D11.3") ||
    name === testProjectName("Tier_1", "D11.4") ||
    name === testProjectName("Tier_1", "D11.5") ||
    name === testProjectName("Tier_1", "D12.1") ||
    name === testProjectName("Tier_1", "D12.2") ||
    name === testProjectName("Tier_1", "D12.3") ||
    name === testProjectName("Tier_1", "D12.4") ||
    name === testProjectName("Tier_1", "D12.5") ||
    name === testProjectName("Tier_1", "MDS.1.1") ||
    name === testProjectName("Tier_1", "MDS.1.2") ||
    name === testProjectName("Tier_1", "MDS.1.3") ||
    name === testProjectName("Tier_1", "RND.D1.1") ||
    name === testProjectName("Tier_1", "RND.D1.2") ||
    name === testProjectName("Tier_1", "RND.D1.3") ||
    name === RENDER_MANIFEST_SUBMITTED_PROJECT ||
    name === HANDOVER_OPEN_PROJECT ||
    name === HANDOVER_SUBMITTED_PROJECT ||
    name === HANDED_OVER_PROJECT ||
    name === HANDED_OVER_EARLIER_PROJECT
  ) {
    return designStages.length
  }

  if (
    topologyProjects.includes(name) ||
    organStructureProjects.includes(name)
  ) {
    return designStages.length
  }

  const tested = [
    ...designStages.map(([toolId]) => toolId),
    "P4.1a",
    "P4.1b",
    "P4.2a",
    "P4.2b",
    "P4.3",
    "P4.4a",
    "P4.4b",
    "P4.5a",
    "P4.5b",
    "P5a.1",
    "P5a.2",
    "P5a.3",
    "P5a.4",
    "P5a.5",
    "P5b.1",
    "P5b.2",
    "P6.1",
    "P6.2",
    "D6.5.1",
    "D6.5.2a",
    "D6.5.2",
    "D6.5.3",
    "D6.5.4",
    "D6.1",
    "D6.2",
    "D6.3",
    "D6.4",
    "D6.5",
    "D6.6",
    "D6.7",
    "D6.8",
    "D6.9",
    "D6.10",
    "D6.11",
    "D7.1",
    "D7.2",
    "D7.3",
    "D7.4",
    "D7.5",
    "D7.6",
    "D7.7",
    "D8.2",
    "D8.3",
    "D8.1",
    "D8.4",
    "D8.5",
    "D8.6",
    "D9.1",
    "D9.2",
    "D9.3",
    "D9.4",
    "D9.5",
    "D9.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
    "D10.3",
    "D10.4",
    "D10.5",
    "D11.1",
    "D10.6",
    "D11.2",
    "D11.3",
    "D11.4",
    "D11.5",
    "D12.1",
    "D12.2",
    "D12.3",
  ]

  const at = tested.findIndex(
    (toolId) => name === testProjectName("Tier_1", toolId)
  )

  return at === -1 ? undefined : Math.min(at, designStages.length)
}

// Workbook 4's locked records: D4.1 on D4.2's test project; D4.1 and D4.2
// on D4.3's test project; D4.1, D4.2 and D4.3 on D4.4's test project and
// on the project whose team is locked; and D4.1 to D4.4 on D4.5's test
// project; D4.1 to D4.5 on D4.6's test project; D4.1 to D4.6 on D4.7's
// test project; D4.1 to D4.7 on D4.8's test project; and all of Workbook 4
// on P1.1's test project, where D4.8's lock opens Workbook 5; and all of
// Workbook 4 with P1.1 locked on P1.2's test project, with P1.1
// and P1.2 locked on P1.3's, with P1.1 to P1.3 locked on
// P1.4's, with P1.1 to P1.4 locked on P1.5's, and with P1.1
// to P1.5 locked on P1.6's, with P1.1 to P1.6 locked on
// P2.1's, with P1.1 to P2.1 locked on P2.2's, with P1.1 to P2.2 locked
// on P3a.1's and on the project whose P3a.1 is submitted, and with P1.1
// to P3a.1 locked on P3a.2's and on the project whose P3a.2 is submitted,
// and with P1.1 to P3a.2 locked on P3a.3's and on the project whose P3a.3
// is submitted, and with P1.1 to P3a.3 locked on P3b.1's and on the project
// whose P3b.1 is submitted
// (`designLocked`).
function teamRecords(name: string): SeedRecord[] {
  const notes: SeedRecord = {
    toolId: "D4.1",
    state: "locked",
    day: 76,
    payload: stageD41(),
  }

  if (name === testProjectName("Tier_1", "D4.2")) {
    return [notes]
  }

  const request: SeedRecord = {
    toolId: "D4.2",
    state: "locked",
    day: 79,
    payload: stageD42(),
  }

  if (name === testProjectName("Tier_1", "D4.3")) {
    return [notes, request]
  }

  const assignment: SeedRecord = {
    toolId: "D4.3",
    state: "locked",
    day: 81,
    payload: stageD43(),
  }

  const access: SeedRecord = {
    toolId: "D4.4",
    state: "locked",
    day: 84,
    payload: stageD44(),
  }

  if (name === testProjectName("Tier_1", "D4.5")) {
    return [notes, request, assignment, access]
  }

  if (name === testProjectName("Tier_1", "D4.6")) {
    return [
      notes,
      request,
      assignment,
      access,
      { toolId: "D4.5", state: "locked", day: 85, payload: stageD45() },
    ]
  }

  if (name === testProjectName("Tier_1", "D4.7")) {
    return [
      notes,
      request,
      assignment,
      access,
      { toolId: "D4.5", state: "locked", day: 85, payload: stageD45() },
      { toolId: "D4.6", state: "locked", day: 86, payload: stageD46(name) },
    ]
  }

  if (name === testProjectName("Tier_1", "D4.8")) {
    return [
      notes,
      request,
      assignment,
      access,
      { toolId: "D4.5", state: "locked", day: 85, payload: stageD45() },
      { toolId: "D4.6", state: "locked", day: 86, payload: stageD46(name) },
      { toolId: "D4.7", state: "locked", day: 87, payload: stageD47() },
    ]
  }

  const designed = designLocked(name)

  if (designed !== undefined) {
    return [
      notes,
      request,
      assignment,
      access,
      { toolId: "D4.5", state: "locked", day: 85, payload: stageD45() },
      { toolId: "D4.6", state: "locked", day: 86, payload: stageD46(name) },
      { toolId: "D4.7", state: "locked", day: 87, payload: stageD47() },
      { toolId: "D4.8", state: "locked", day: 88, payload: stageD48() },
      ...designStages
        .slice(0, designed)
        .map(([toolId, payload], index): SeedRecord => ({
          toolId,
          state: "locked",
          day: 91 + index,
          payload: payload(name),
        })),
      ...(name === DIAGRAM_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P3a.1",
              state: "submitted",
              day: 99,
              payload: stageP3a1(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === OPERATIONS_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P3a.2",
              state: "submitted",
              day: 100,
              payload: stageP3a2(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === DRAWING_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P3a.3",
              state: "submitted",
              day: 101,
              payload: stageP3a3(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === FUNCTIONS_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P3b.1",
              state: "submitted",
              day: 102,
              payload: stageP3b1(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === EVOKED_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P3b.2",
              state: "submitted",
              day: 103,
              payload: stageP3b2(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === FUNCTION_DIAGRAM_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P3b.3",
              state: "submitted",
              day: 104,
              payload: stageP3b3(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === MATRIX_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P4.1a",
              state: "submitted",
              day: 105,
              payload: stageP41a(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === testProjectName("Tier_1", "P4.1b") ||
      name === testProjectName("Tier_1", "P4.2a") ||
      name === EVOKED_MATRIX_SUBMITTED_PROJECT ||
      name === CONCEPT_SYNTHESIS_SUBMITTED_PROJECT ||
      evokedConceptPictures.has(name)
        ? [
            {
              toolId: "P4.1a",
              state: "locked",
              day: 105,
              payload: stageP41a(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === testProjectName("Tier_1", "P4.2a")
        ? [
            {
              toolId: "P4.1b",
              state: "locked",
              day: 106,
              payload: stageP41b(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === EVOKED_MATRIX_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P4.1b",
              state: "submitted",
              day: 106,
              payload: stageP41b(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === CONCEPT_SYNTHESIS_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P4.1b",
              state: "locked",
              day: 106,
              payload: stageP41b(),
            } satisfies SeedRecord,
            {
              toolId: "P4.2a",
              state: "submitted",
              day: 107,
              payload: stageP42a(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(evokedConceptPictures.has(name)
        ? [
            {
              toolId: "P4.1b",
              state: "locked",
              day: 106,
              payload: stageP41b(name),
            } satisfies SeedRecord,
            {
              toolId: "P4.2a",
              state: "locked",
              day: 107,
              payload: stageP42a(name),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P4.2b",
              state: "submitted",
              day: 108,
              payload: stageP42b(name),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === testProjectName("Tier_1", "P4.3") ||
      name === BELIEVE_SUBMITTED_PROJECT ||
      topologyProjects.includes(name) ||
      organStructureProjects.includes(name)
        ? [
            {
              toolId: "P4.2b",
              state: "locked",
              day: 108,
              payload: stageP42b(name),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === BELIEVE_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P4.3",
              state: "submitted",
              day: 109,
              payload: stageP43(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(topologyProjects.includes(name) ||
      organStructureProjects.includes(name)
        ? [
            {
              toolId: "P4.3",
              state: "locked",
              day: 109,
              payload: stageP43(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === TOPOLOGY_SUBMITTED_PROJECT ||
      name === TOPOLOGY_SKIPPED_PROJECT
        ? [
            {
              toolId: "P4.4a",
              state: "submitted",
              day: 110,
              payload: stageP44a(name),
            } satisfies SeedRecord,
          ]
        : []),
      ...(iconicProjects.includes(name) || organStructureProjects.includes(name)
        ? [
            {
              toolId: "P4.4a",
              state: "locked",
              day: 110,
              payload: stageP44a(name),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === ICONIC_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P4.4b",
              state: "submitted",
              day: 111,
              payload: stageP44b(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(organStructureProjects.includes(name)
        ? [
            {
              toolId: "P4.4b",
              state: "locked",
              day: 111,
              payload: stageP44b(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === ORGAN_STRUCTURE_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P4.5a",
              state: "submitted",
              day: 112,
              payload: stageP45a(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(finalOrganStructureProjects.includes(name)
        ? [
            {
              toolId: "P4.5a",
              state: "locked",
              day: 112,
              payload: stageP45a(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P4.5b",
              state: "submitted",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P5a.1"),
        CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P5a.1",
              state: "submitted",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P5a.2"),
        DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.1",
              state: "locked",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P5a.2",
              state: "submitted",
              day: 115,
              payload: stageP5a2(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P5a.3"),
        CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.1",
              state: "locked",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.2",
              state: "locked",
              day: 115,
              payload: stageP5a2(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P5a.3",
              state: "submitted",
              day: 116,
              payload: stageP5a3(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P5a.4"),
        CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.1",
              state: "locked",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.2",
              state: "locked",
              day: 115,
              payload: stageP5a2(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.3",
              state: "locked",
              day: 116,
              payload: stageP5a3(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P5a.4",
              state: "submitted",
              day: 117,
              payload: stageP5a4(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P5a.5"),
        PRELIMINARY_LAYOUT_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.1",
              state: "locked",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.2",
              state: "locked",
              day: 115,
              payload: stageP5a2(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.3",
              state: "locked",
              day: 116,
              payload: stageP5a3(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.4",
              state: "locked",
              day: 117,
              payload: stageP5a4(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === PRELIMINARY_LAYOUT_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P5a.5",
              state: "submitted",
              day: 118,
              payload: stageP5a5(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P5b.1"),
        DEFINITIVE_LAYOUT_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.1",
              state: "locked",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.2",
              state: "locked",
              day: 115,
              payload: stageP5a2(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.3",
              state: "locked",
              day: 116,
              payload: stageP5a3(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.4",
              state: "locked",
              day: 117,
              payload: stageP5a4(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.5",
              state: "locked",
              day: 118,
              payload: stageP5a5(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === DEFINITIVE_LAYOUT_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P5b.1",
              state: "submitted",
              day: 119,
              payload: stageP5b1(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P5b.2"),
        PART_SPECIFICATION_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.1",
              state: "locked",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.2",
              state: "locked",
              day: 115,
              payload: stageP5a2(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.3",
              state: "locked",
              day: 116,
              payload: stageP5a3(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.4",
              state: "locked",
              day: 117,
              payload: stageP5a4(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.5",
              state: "locked",
              day: 118,
              payload: stageP5a5(),
            } satisfies SeedRecord,
            {
              toolId: "P5b.1",
              state: "locked",
              day: 119,
              payload: stageP5b1(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === PART_SPECIFICATION_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P5b.2",
              state: "submitted",
              day: 120,
              payload: stageP5b2(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P6.1"),
        CAD_PART_LIST_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.1",
              state: "locked",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.2",
              state: "locked",
              day: 115,
              payload: stageP5a2(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.3",
              state: "locked",
              day: 116,
              payload: stageP5a3(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.4",
              state: "locked",
              day: 117,
              payload: stageP5a4(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.5",
              state: "locked",
              day: 118,
              payload: stageP5a5(),
            } satisfies SeedRecord,
            {
              toolId: "P5b.1",
              state: "locked",
              day: 119,
              payload: stageP5b1(),
            } satisfies SeedRecord,
            {
              toolId: "P5b.2",
              state: "locked",
              day: 120,
              payload: stageP5b2(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === CAD_PART_LIST_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P6.1",
              state: "submitted",
              day: 121,
              payload: stageP61(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "P6.2"),
        ASSEMBLY_TREE_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.1"),
        EDDMS_HUB_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.2a"),
        STANDARD_COMPONENTS_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.2"),
        MASTER_MODEL_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.3"),
        testProjectName("Tier_1", "RND.D1.1"),
        testProjectName("Tier_1", "RND.D1.2"),
        testProjectName("Tier_1", "RND.D1.3"),
        RENDER_MANIFEST_SUBMITTED_PROJECT,
        DRAFTING_EXECUTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.4"),
        FINAL_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.1"),
        DELIVERY_SENT_PROJECT,
        testProjectName("Tier_1", "D6.2"),
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P4.5b",
              state: "locked",
              day: 113,
              payload: stageP45b(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.1",
              state: "locked",
              day: 114,
              payload: stageP5a1(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.2",
              state: "locked",
              day: 115,
              payload: stageP5a2(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.3",
              state: "locked",
              day: 116,
              payload: stageP5a3(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.4",
              state: "locked",
              day: 117,
              payload: stageP5a4(),
            } satisfies SeedRecord,
            {
              toolId: "P5a.5",
              state: "locked",
              day: 118,
              payload: stageP5a5(),
            } satisfies SeedRecord,
            {
              toolId: "P5b.1",
              state: "locked",
              day: 119,
              payload: stageP5b1(),
            } satisfies SeedRecord,
            {
              toolId: "P5b.2",
              state: "locked",
              day: 120,
              payload: stageP5b2(),
            } satisfies SeedRecord,
            {
              toolId: "P6.1",
              state: "locked",
              day: 121,
              payload: stageP61(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === ASSEMBLY_TREE_SUBMITTED_PROJECT
        ? [
            {
              toolId: "P6.2",
              state: "submitted",
              day: 122,
              payload: stageP62(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "D6.5.1"),
        EDDMS_HUB_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.2a"),
        STANDARD_COMPONENTS_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.2"),
        MASTER_MODEL_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.3"),
        testProjectName("Tier_1", "RND.D1.1"),
        testProjectName("Tier_1", "RND.D1.2"),
        testProjectName("Tier_1", "RND.D1.3"),
        RENDER_MANIFEST_SUBMITTED_PROJECT,
        DRAFTING_EXECUTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.4"),
        FINAL_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.1"),
        DELIVERY_SENT_PROJECT,
        testProjectName("Tier_1", "D6.2"),
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "P6.2",
              state: "locked",
              day: 122,
              payload: stageP62(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        EDDMS_HUB_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.2a"),
        STANDARD_COMPONENTS_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.2"),
        MASTER_MODEL_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.3"),
        testProjectName("Tier_1", "RND.D1.1"),
        testProjectName("Tier_1", "RND.D1.2"),
        testProjectName("Tier_1", "RND.D1.3"),
        RENDER_MANIFEST_SUBMITTED_PROJECT,
        DRAFTING_EXECUTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.4"),
        FINAL_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.1"),
        DELIVERY_SENT_PROJECT,
        testProjectName("Tier_1", "D6.2"),
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.5.1",
              state: "locked",
              day: 123,
              payload: stageD651(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        STANDARD_COMPONENTS_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.2"),
        MASTER_MODEL_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.3"),
        testProjectName("Tier_1", "RND.D1.1"),
        testProjectName("Tier_1", "RND.D1.2"),
        testProjectName("Tier_1", "RND.D1.3"),
        RENDER_MANIFEST_SUBMITTED_PROJECT,
        DRAFTING_EXECUTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.4"),
        FINAL_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.1"),
        DELIVERY_SENT_PROJECT,
        testProjectName("Tier_1", "D6.2"),
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.5.2a",
              state: "locked",
              day: 124,
              payload: stageD652a(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        MASTER_MODEL_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.3"),
        testProjectName("Tier_1", "RND.D1.1"),
        testProjectName("Tier_1", "RND.D1.2"),
        testProjectName("Tier_1", "RND.D1.3"),
        RENDER_MANIFEST_SUBMITTED_PROJECT,
        DRAFTING_EXECUTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.4"),
        FINAL_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.1"),
        DELIVERY_SENT_PROJECT,
        testProjectName("Tier_1", "D6.2"),
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.5.2",
              state: "locked",
              day: 125,
              payload: stageD652(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        DRAFTING_EXECUTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.5.4"),
        FINAL_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.1"),
        DELIVERY_SENT_PROJECT,
        testProjectName("Tier_1", "D6.2"),
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.5.3",
              state: "locked",
              day: 126,
              payload: stageD653(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === DRAFTING_EXECUTION_SUBMITTED_PROJECT
        ? [
            {
              toolId: "RND.D1.1",
              state: "draft",
              day: 127,
              payload: stageRndD11(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "RND.D1.2"),
        testProjectName("Tier_1", "RND.D1.3"),
        RENDER_MANIFEST_SUBMITTED_PROJECT,
        MASTER_MODEL_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "RND.D1.1",
              state: "locked",
              day: 127,
              payload: stageRndD11(true),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === MASTER_MODEL_SUBMITTED_PROJECT
        ? [
            {
              toolId: "RND.D1.2",
              state: "draft",
              day: 128,
              payload: stageRndD12(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "RND.D1.3"),
        RENDER_MANIFEST_SUBMITTED_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "RND.D1.2",
              state: "locked",
              day: 128,
              payload: stageRndD12(true),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === RENDER_MANIFEST_SUBMITTED_PROJECT
        ? [
            {
              toolId: "RND.D1.3",
              state: "submitted",
              day: 129,
              payload: stageRndD13(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === FINAL_QA_SUBMITTED_PROJECT
        ? [
            {
              toolId: "D6.5.4",
              state: "submitted",
              day: 127,
              payload: stageD654(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "D6.1"),
        DELIVERY_SENT_PROJECT,
        testProjectName("Tier_1", "D6.2"),
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.5.4",
              state: "locked",
              day: 127,
              payload: stageD654(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        DELIVERY_SENT_PROJECT,
        testProjectName("Tier_1", "D6.2"),
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.1",
              state: "locked",
              day: 128,
              payload: stageD61(name),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        PRESENTATION_SENT_PROJECT,
        testProjectName("Tier_1", "D6.3"),
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.2",
              state: "locked",
              day: 129,
              payload: stageD62(name),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        MINUTES_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.4"),
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.3",
              state: "locked",
              day: 130,
              payload: stageD63(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        FEEDBACK_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.5"),
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.4",
              state: "locked",
              day: 132,
              payload: stageD64(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        REVISION_LOG_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.6"),
        SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.5",
              state: "locked",
              day: 133,
              payload: stageD65(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === SCOPE_ASSESSMENT_SUBMITTED_PROJECT
        ? [
            {
              toolId: "D6.6",
              state: "submitted",
              day: 134,
              payload: stageD66(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "D6.7"),
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.6",
              state: "locked",
              day: 135,
              payload: stageD66Signed(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        REVISION_TICKETS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.8"),
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SENT_BACK_PROJECT,
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.7",
              state: "locked",
              day: 140,
              payload: stageD67(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        REVISED_TDP_SIGNED_PROJECT,
        testProjectName("Tier_1", "D6.9"),
        REVISION_QA_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.8",
              state: "locked",
              day: 145,
              payload: stageD68(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === REVISION_QA_SENT_BACK_PROJECT
        ? [
            {
              toolId: "D6.9",
              state: "locked",
              day: 147,
              payload: stageD69([1]),
            } satisfies SeedRecord,
            {
              toolId: "D6.8",
              state: "draft",
              day: 148,
              payload: stageD68SentBack(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === REVISION_QA_SUBMITTED_PROJECT
        ? [
            {
              toolId: "D6.9",
              state: "submitted",
              day: 147,
              payload: stageD69(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "D6.10"),
        ACCEPTANCE_SENT_PROJECT,
        ACCEPTANCE_REVISIONS_PROJECT,
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.9",
              state: "locked",
              day: 147,
              payload: stageD69Signed(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === ACCEPTANCE_SENT_PROJECT
        ? [
            {
              toolId: "D6.10",
              state: "draft",
              day: 149,
              payload: stageD610Sent(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === ACCEPTANCE_REVISIONS_PROJECT
        ? [
            {
              toolId: "D6.10",
              state: "locked",
              day: 150,
              payload: stageD610Revisions(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "D6.11"),
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.10",
              state: "locked",
              day: 150,
              payload: stageD610Accepted(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        PHASE_CLOSED_PROJECT,
        testProjectName("Tier_1", "D7.1"),
        BOM_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D6.11",
              state: "locked",
              day: 151,
              payload: stageD611(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === BOM_SUBMITTED_PROJECT
        ? [
            {
              toolId: "D7.1",
              state: "submitted",
              day: 153,
              payload: stageD71(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "D7.2"),
        PROCUREMENT_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D7.1",
              state: "locked",
              day: 154,
              payload: stageD71Signed(),
            } satisfies SeedRecord,
          ]
        : []),
      ...(name === PROCUREMENT_SUBMITTED_PROJECT
        ? [
            {
              toolId: "D7.2",
              state: "submitted",
              day: 156,
              payload: stageD72(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        testProjectName("Tier_1", "D7.3"),
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? [
            {
              toolId: "D7.2",
              state: "locked",
              day: 156,
              payload: stageD72Signed(),
            } satisfies SeedRecord,
          ]
        : []),
      ...([
        RFQS_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.4"),
        VENDOR_SELECTION_SUBMITTED_PROJECT,
        testProjectName("Tier_1", "D7.5"),
        PURCHASE_ORDER_SUBMITTED_PROJECT,
        PURCHASE_ORDER_SIGNED_PROJECT,
        testProjectName("Tier_1", "D7.6"),
        testProjectName("Tier_1", "D7.7"),
        testProjectName("Tier_1", "D8.2"),
        testProjectName("Tier_1", "D8.3"),
        testProjectName("Tier_1", "D8.1"),
        testProjectName("Tier_1", "D8.4"),
        testProjectName("Tier_1", "D8.5"),
        testProjectName("Tier_1", "D8.6"),
        testProjectName("Tier_1", "D9.1"),
        testProjectName("Tier_1", "D9.2"),
        testProjectName("Tier_1", "D9.3"),
        testProjectName("Tier_1", "D9.4"),
        testProjectName("Tier_1", "D9.5"),
        testProjectName("Tier_1", "D9.6"),
        testProjectName("Tier_1", "D9.7"),
        testProjectName("Tier_1", "D9.8"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        INSPECTION_SUBMITTED_PROJECT,
        INSPECTION_FOLLOW_UP_PROJECT,
        LEDGER_SUBMITTED_PROJECT,
        SHIFT_CHECKED_PROJECT,
        BRIEFING_SIGNING_PROJECT,
        WORK_ORDER_SUBMITTED_PROJECT,
        BATCH_HELD_PROJECT,
        TRAVELER_SUBMITTED_PROJECT,
        INSPECTIONS_PROJECT,
        COMPLETION_READY_PROJECT,
        COMPLETION_SUBMITTED_PROJECT,
        QA_PREP_PROJECT,
        QA_LOCKED_PROJECT,
        VISUAL_FAILED_PROJECT,
        VISUAL_PASSED_PROJECT,
        AUDIT_SUBMITTED_PROJECT,
        AUDIT_PASSED_PROJECT,
        LOAD_FAILED_PROJECT,
        NCR_SUBMITTED_PROJECT,
        NCR_DECIDED_PROJECT,
        REWORK_SUBMITTED_PROJECT,
        REWORK_TAGGED_PROJECT,
        REWORK_APPROVED_PROJECT,
        RELEASE_READY_PROJECT,
        RELEASE_OPEN_PROJECT,
        RELEASE_SUBMITTED_PROJECT,
        RELEASE_LE_SIGNED_PROJECT,
        DELIVERY_SUBMITTED_PROJECT,
        DELIVERY_CLEARED_PROJECT,
        testProjectName("Tier_1", "D10.1"),
        testProjectName("Tier_1", "D10.2"),
        testProjectName("Tier_1", "D10.3"),
        testProjectName("Tier_1", "D10.4"),
        testProjectName("Tier_1", "D10.5"),
        testProjectName("Tier_1", "D11.1"),
        testProjectName("Tier_1", "D10.6"),
        testProjectName("Tier_1", "D11.2"),
        testProjectName("Tier_1", "D11.3"),
        testProjectName("Tier_1", "D11.4"),
        testProjectName("Tier_1", "D11.5"),
        testProjectName("Tier_1", "D12.1"),
        testProjectName("Tier_1", "D12.2"),
        testProjectName("Tier_1", "D12.3"),
        testProjectName("Tier_1", "D12.4"),
        AS_BUILT_SUBMITTED_PROJECT,
        AUTHORING_OPEN_PROJECT,
        AUTHORING_SUBMITTED_PROJECT,
        PACKAGE_OPEN_PROJECT,
        PACKAGE_SUBMITTED_PROJECT,
        VAULT_OPEN_PROJECT,
        VAULT_SUBMITTED_PROJECT,
        LESSONS_OPEN_PROJECT,
        LESSONS_SUBMITTED_PROJECT,
        WAYBILL_OPEN_PROJECT,
        WAYBILL_SIGNED_PROJECT,
        TRANSIT_OPEN_PROJECT,
        TRANSIT_SUBMITTED_PROJECT,
        ACCEPTANCE_OPEN_PROJECT,
        ACCEPTANCE_SUBMITTED_PROJECT,
        CERTIFICATE_OPEN_PROJECT,
        CERTIFICATE_CLIENT_PROJECT,
        CERTIFICATE_HE_PROJECT,
        BILLING_OPEN_PROJECT,
        BILLING_SUBMITTED_PROJECT,
        LATE_DELIVERY_PROJECT,
        BILLED_PROJECT,
        TRAINING_OPEN_PROJECT,
        TRAINING_SUBMITTED_PROJECT,
        COMPETENCY_PROJECT,
        SUPPORT_OPEN_PROJECT,
        SUPPORT_FINAL_PROJECT,
        HANDOVER_OPEN_PROJECT,
        HANDOVER_SUBMITTED_PROJECT,
        HANDED_OVER_PROJECT,
        HANDED_OVER_EARLIER_PROJECT,
      ].includes(name)
        ? signedRfqs()
        : []),
      ...(name === VENDOR_SELECTION_SUBMITTED_PROJECT
        ? [comparison("submitted")]
        : []),
      ...(name === testProjectName("Tier_1", "D7.5")
        ? [comparison("locked"), purchaseOrder("draft")]
        : []),
      ...(name === PURCHASE_ORDER_SUBMITTED_PROJECT
        ? [comparison("locked"), purchaseOrder("submitted")]
        : []),
      ...(name === PURCHASE_ORDER_SIGNED_PROJECT
        ? [comparison("locked"), purchaseOrder("approved")]
        : []),
      ...(name === testProjectName("Tier_1", "D7.6")
        ? [comparison("locked"), purchaseOrder("locked"), delivery("draft")]
        : []),
      ...(name === INSPECTION_SUBMITTED_PROJECT
        ? [comparison("locked"), purchaseOrder("locked"), delivery("submitted")]
        : []),
      ...(name === INSPECTION_FOLLOW_UP_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            followUpDelivery(),
          ]
        : []),
      ...(name === testProjectName("Tier_1", "D7.7")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
          ]
        : []),
      ...(name === LEDGER_SUBMITTED_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger(),
          ]
        : []),
      ...(name === testProjectName("Tier_1", "D8.2")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
          ]
        : []),
      ...(name === SHIFT_CHECKED_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            shiftChecklist(),
          ]
        : []),
      ...(name === testProjectName("Tier_1", "D8.3")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            shiftChecklist(),
          ]
        : []),
      ...(name === BRIEFING_SIGNING_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            shiftChecklist(),
            safetyBriefing(),
          ]
        : []),
      // Two shifts briefed, so the WS can start either's work order.
      ...(name === testProjectName("Tier_1", "D8.1")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            shiftChecklist(),
            safetyBriefing("locked"),
            nextShift(shiftChecklist()),
            nextShift(safetyBriefing("locked")),
          ]
        : []),
      // The 21 Jun 2027 shift's work order waits for the LE; the 22 Jun
      // shift is briefed, so the WS can start its work order.
      ...(name === WORK_ORDER_SUBMITTED_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            shiftChecklist(),
            safetyBriefing("locked"),
            nextShift(shiftChecklist()),
            nextShift(safetyBriefing("locked")),
            jobProcess(),
          ]
        : []),
      // Workbook 8 open, so the WS can start a batch's traveler.
      ...(name === testProjectName("Tier_1", "D8.4")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
          ]
        : []),
      ...(name === BATCH_HELD_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("draft"),
          ]
        : []),
      // Workbook 8 open with a batch's traveler, so the WS can start an
      // inspection of it.
      ...(name === testProjectName("Tier_1", "D8.5")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
          ]
        : []),
      ...(name === INSPECTIONS_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "held"),
            inspection(2, "cleared"),
            inspection(3, "submitted"),
          ]
        : []),
      // Every batch's traveler locked and the latest D8.5 clearing it, so
      // the WS can close fabrication.
      ...(name === testProjectName("Tier_1", "D8.6")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
          ]
        : []),
      // Fabrication closed: D8.6 locked, so Workbook 9 opens.
      ...(name === testProjectName("Tier_1", "D9.1")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
            lockedNotice(),
          ]
        : []),
      // D9.1 locked, so the app started D9.2's Run 1.
      ...(name === testProjectName("Tier_1", "D9.2")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
            lockedNotice(),
            qaChecklist("locked"),
            visualRun(1, "draft"),
          ]
        : []),
      // D9.2's Run 1 locked, so the app started D9.3's Run 1.
      ...(name === testProjectName("Tier_1", "D9.3")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
            lockedNotice(),
            qaChecklist("locked"),
            visualRun(1, "locked"),
            auditRun(1, "draft"),
          ]
        : []),
      // D9.3's Run 1 locked, so the app started D9.4's Run 1.
      ...(name === testProjectName("Tier_1", "D9.4")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
            lockedNotice(),
            qaChecklist("locked"),
            visualRun(1, "locked"),
            auditRun(1, "locked"),
            loadRun(1, "draft"),
          ]
        : []),
      // D9.4's Run 1 locked with the base frame failing, so the app raised
      // its NCR.
      ...(name === testProjectName("Tier_1", "D9.5")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
            lockedNotice(),
            qaChecklist("locked"),
            visualRun(1, "locked"),
            auditRun(1, "locked"),
            loadRun(1, "locked"),
            ncr("D9.4", "draft"),
          ]
        : []),
      // The NCR for D9.4's base frame locked as REWORK, so the app started
      // its rework order.
      ...(name === testProjectName("Tier_1", "D9.6")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
            lockedNotice(),
            qaChecklist("locked"),
            visualRun(1, "locked"),
            auditRun(1, "locked"),
            loadRun(1, "locked"),
            ncr("D9.4", "locked"),
            rework("draft"),
          ]
        : []),
      // Every inspection's first run passed, so D9.7 opened.
      ...(name === testProjectName("Tier_1", "D9.7")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
            lockedNotice(),
            qaChecklist("locked"),
            visualRun(1, "locked"),
            auditRun(1, "locked"),
            loadRun(1, "locked", true),
            release("draft"),
          ]
        : []),
      // D9.7's certificate locked, so D9.8 opened.
      ...(name === testProjectName("Tier_1", "D9.8")
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            inspection(1, "cleared"),
            lockedNotice(),
            qaChecklist("locked"),
            visualRun(1, "locked", "Med"),
            ncr("D9.2", "locked", USE_AS_IS),
            auditRun(1, "locked"),
            loadRun(1, "locked", true),
            release("locked"),
          ]
        : []),
      // Fabrication closed, D8.6 locked: D9.1 drafted by the QA Officer
      // with the calipers failing, or signed and locked.
      ...(name === QA_PREP_PROJECT ||
      name === QA_LOCKED_PROJECT ||
      name === VISUAL_FAILED_PROJECT ||
      name === VISUAL_PASSED_PROJECT ||
      name === AUDIT_SUBMITTED_PROJECT ||
      name === AUDIT_PASSED_PROJECT ||
      name === LOAD_FAILED_PROJECT ||
      name === NCR_SUBMITTED_PROJECT ||
      name === NCR_DECIDED_PROJECT ||
      name === REWORK_SUBMITTED_PROJECT ||
      name === REWORK_TAGGED_PROJECT ||
      name === REWORK_APPROVED_PROJECT ||
      name === RELEASE_READY_PROJECT ||
      name === RELEASE_OPEN_PROJECT ||
      name === RELEASE_SUBMITTED_PROJECT ||
      name === RELEASE_LE_SIGNED_PROJECT ||
      name === DELIVERY_SUBMITTED_PROJECT ||
      name === DELIVERY_CLEARED_PROJECT ||
      name === testProjectName("Tier_1", "D10.1") ||
      name === AS_BUILT_SUBMITTED_PROJECT ||
      name === testProjectName("Tier_1", "D10.2") ||
      name === AUTHORING_OPEN_PROJECT ||
      name === AUTHORING_SUBMITTED_PROJECT ||
      name === testProjectName("Tier_1", "D10.3") ||
      name === PACKAGE_OPEN_PROJECT ||
      name === PACKAGE_SUBMITTED_PROJECT ||
      name === testProjectName("Tier_1", "D10.4") ||
      name === VAULT_OPEN_PROJECT ||
      name === VAULT_SUBMITTED_PROJECT ||
      name === testProjectName("Tier_1", "D10.5") ||
      name === LESSONS_OPEN_PROJECT ||
      name === LESSONS_SUBMITTED_PROJECT ||
      name === testProjectName("Tier_1", "D11.1") ||
      name === WAYBILL_OPEN_PROJECT ||
      name === WAYBILL_SIGNED_PROJECT ||
      name === TRANSIT_OPEN_PROJECT ||
      name === TRANSIT_SUBMITTED_PROJECT ||
      name === ACCEPTANCE_OPEN_PROJECT ||
      name === ACCEPTANCE_SUBMITTED_PROJECT ||
      name === CERTIFICATE_OPEN_PROJECT ||
      name === CERTIFICATE_CLIENT_PROJECT ||
      name === CERTIFICATE_HE_PROJECT ||
      name === BILLING_OPEN_PROJECT ||
      name === BILLING_SUBMITTED_PROJECT ||
      name === LATE_DELIVERY_PROJECT ||
      name === BILLED_PROJECT ||
      name === TRAINING_OPEN_PROJECT ||
      name === TRAINING_SUBMITTED_PROJECT ||
      name === COMPETENCY_PROJECT ||
      name === SUPPORT_OPEN_PROJECT ||
      name === SUPPORT_FINAL_PROJECT ||
      name === testProjectName("Tier_1", "D10.6") ||
      name === testProjectName("Tier_1", "D11.2") ||
      name === testProjectName("Tier_1", "D11.3") ||
      name === testProjectName("Tier_1", "D11.4") ||
      name === testProjectName("Tier_1", "D11.5") ||
      name === testProjectName("Tier_1", "D12.1") ||
      name === testProjectName("Tier_1", "D12.2") ||
      name === testProjectName("Tier_1", "D12.3") ||
      name === testProjectName("Tier_1", "D12.4") ||
      name === testProjectName("Tier_1", "D12.5") ||
      name === testProjectName("Tier_1", "MDS.1.1") ||
      name === testProjectName("Tier_1", "MDS.1.2") ||
      name === testProjectName("Tier_1", "MDS.1.3") ||
      name === HANDOVER_OPEN_PROJECT ||
      name === HANDOVER_SUBMITTED_PROJECT ||
      name === HANDED_OVER_PROJECT ||
      name === HANDED_OVER_EARLIER_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            secondBatch(),
            inspection(1, "held"),
            inspection(2, "cleared"),
            lockedNotice(),
            qaChecklist(name === QA_PREP_PROJECT ? "draft" : "locked"),
            ...(name === QA_LOCKED_PROJECT ? [visualRun(1, "draft")] : []),
            ...(name === VISUAL_FAILED_PROJECT
              ? [visualRun(1, "locked", "Med"), ncr("D9.2", "draft")]
              : []),
            ...(name === RELEASE_READY_PROJECT ||
            name === RELEASE_SUBMITTED_PROJECT ||
            name === RELEASE_LE_SIGNED_PROJECT ||
            name === DELIVERY_SUBMITTED_PROJECT ||
            name === DELIVERY_CLEARED_PROJECT ||
            name === testProjectName("Tier_1", "D10.1") ||
            name === AS_BUILT_SUBMITTED_PROJECT ||
            name === testProjectName("Tier_1", "D10.2") ||
            name === AUTHORING_OPEN_PROJECT ||
            name === AUTHORING_SUBMITTED_PROJECT ||
            name === testProjectName("Tier_1", "D10.3") ||
            name === PACKAGE_OPEN_PROJECT ||
            name === PACKAGE_SUBMITTED_PROJECT ||
            name === testProjectName("Tier_1", "D10.4") ||
            name === VAULT_OPEN_PROJECT ||
            name === VAULT_SUBMITTED_PROJECT ||
            name === testProjectName("Tier_1", "D10.5") ||
            name === LESSONS_OPEN_PROJECT ||
            name === LESSONS_SUBMITTED_PROJECT ||
            name === testProjectName("Tier_1", "D11.1") ||
            name === WAYBILL_OPEN_PROJECT ||
            name === WAYBILL_SIGNED_PROJECT ||
            name === TRANSIT_OPEN_PROJECT ||
            name === TRANSIT_SUBMITTED_PROJECT ||
            name === ACCEPTANCE_OPEN_PROJECT ||
            name === ACCEPTANCE_SUBMITTED_PROJECT ||
            name === CERTIFICATE_OPEN_PROJECT ||
            name === CERTIFICATE_CLIENT_PROJECT ||
            name === CERTIFICATE_HE_PROJECT ||
            name === BILLING_OPEN_PROJECT ||
            name === BILLING_SUBMITTED_PROJECT ||
            name === LATE_DELIVERY_PROJECT ||
            name === BILLED_PROJECT ||
            name === TRAINING_OPEN_PROJECT ||
            name === TRAINING_SUBMITTED_PROJECT ||
            name === COMPETENCY_PROJECT ||
            name === SUPPORT_OPEN_PROJECT ||
            name === SUPPORT_FINAL_PROJECT ||
            name === testProjectName("Tier_1", "D10.6") ||
            name === testProjectName("Tier_1", "D11.2") ||
            name === testProjectName("Tier_1", "D11.3") ||
            name === testProjectName("Tier_1", "D11.4") ||
            name === testProjectName("Tier_1", "D11.5") ||
            name === testProjectName("Tier_1", "D12.1") ||
            name === testProjectName("Tier_1", "D12.2") ||
            name === testProjectName("Tier_1", "D12.3") ||
            name === testProjectName("Tier_1", "D12.4") ||
            name === testProjectName("Tier_1", "D12.5") ||
            name === testProjectName("Tier_1", "MDS.1.1") ||
            name === testProjectName("Tier_1", "MDS.1.2") ||
            name === testProjectName("Tier_1", "MDS.1.3") ||
            name === HANDOVER_OPEN_PROJECT ||
            name === HANDOVER_SUBMITTED_PROJECT ||
            name === HANDED_OVER_PROJECT ||
            name === HANDED_OVER_EARLIER_PROJECT
              ? [
                  visualRun(1, "locked", "Med"),
                  ncr("D9.2", "locked", USE_AS_IS),
                  auditRun(1, "locked"),
                  loadRun(1, "locked", true),
                ]
              : []),
            ...(name === RELEASE_OPEN_PROJECT
              ? [
                  visualRun(1, "locked"),
                  auditRun(1, "locked", true),
                  loadRun(1, "locked", true),
                  // The NCR for D9.3's hopper width, still with the LE, so
                  // D9.3 stays Open on the certificate.
                  ncr("D9.3", "submitted"),
                ]
              : []),
            ...(name === RELEASE_READY_PROJECT ? [release("draft")] : []),
            ...(name === RELEASE_SUBMITTED_PROJECT
              ? [release("submitted")]
              : []),
            ...(name === RELEASE_LE_SIGNED_PROJECT
              ? [release("leSigned")]
              : []),
            ...(name === DELIVERY_SUBMITTED_PROJECT
              ? [release("locked"), deliveryNotice("submitted")]
              : []),
            ...(name === DELIVERY_CLEARED_PROJECT ||
            name === testProjectName("Tier_1", "D10.1")
              ? [release("locked"), deliveryNotice("locked")]
              : []),
            // D9.8 locked, so Workbook 11 opened: D11.1 for the LO.
            ...(name === testProjectName("Tier_1", "D11.1") ||
            name === WAYBILL_OPEN_PROJECT ||
            name === WAYBILL_SIGNED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  ...(name === WAYBILL_SIGNED_PROJECT ||
                  name === testProjectName("Tier_1", "D10.6") ||
                  name === testProjectName("Tier_1", "D11.2") ||
                  name === testProjectName("Tier_1", "D11.3") ||
                  name === testProjectName("Tier_1", "D11.4") ||
                  name === testProjectName("Tier_1", "D11.5") ||
                  name === testProjectName("Tier_1", "D12.1") ||
                  name === testProjectName("Tier_1", "D12.2") ||
                  name === testProjectName("Tier_1", "D12.3") ||
                  name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === HANDOVER_OPEN_PROJECT ||
                  name === HANDOVER_SUBMITTED_PROJECT ||
                  name === HANDED_OVER_PROJECT ||
                  name === HANDED_OVER_EARLIER_PROJECT
                    ? [dispatchWaybill("driverSigned")]
                    : []),
                ]
              : []),
            ...(name === AS_BUILT_SUBMITTED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  asBuiltModification("submitted"),
                ]
              : []),
            // D10.1 locked by the LE, so D10.2 opened.
            ...(name === testProjectName("Tier_1", "D10.2") ||
            name === AUTHORING_OPEN_PROJECT ||
            name === AUTHORING_SUBMITTED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  asBuiltModification("locked"),
                  ...(name === AUTHORING_SUBMITTED_PROJECT
                    ? [technicalAuthoring("submitted")]
                    : []),
                ]
              : []),
            // D10.2 locked by the HE, so D10.3 opened.
            ...(name === testProjectName("Tier_1", "D10.3") ||
            name === PACKAGE_OPEN_PROJECT ||
            name === PACKAGE_SUBMITTED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  asBuiltModification("locked"),
                  technicalAuthoring("locked"),
                  ...(name === PACKAGE_SUBMITTED_PROJECT
                    ? [technicalDataPackage("submitted")]
                    : []),
                ]
              : []),
            // D10.3 locked by the HE, so D10.4 opened.
            ...(name === testProjectName("Tier_1", "D10.4") ||
            name === VAULT_OPEN_PROJECT ||
            name === VAULT_SUBMITTED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  asBuiltModification("locked"),
                  technicalAuthoring("locked"),
                  technicalDataPackage("locked"),
                  ...(name === VAULT_SUBMITTED_PROJECT
                    ? [vaultLock("submitted")]
                    : []),
                ]
              : []),
            // D10.4 locked by the HE, so D10.5 opened.
            ...(name === testProjectName("Tier_1", "D10.5") ||
            name === LESSONS_OPEN_PROJECT ||
            name === LESSONS_SUBMITTED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  asBuiltModification("locked"),
                  technicalAuthoring("locked"),
                  technicalDataPackage("locked"),
                  vaultLock("locked"),
                  ...(name === LESSONS_SUBMITTED_PROJECT
                    ? [lessonsLearned("submitted")]
                    : []),
                ]
              : []),
            // D10.5 locked by the HE and D11.1 by the LO, so D10.6 opened
            // for CR.
            ...(name === testProjectName("Tier_1", "D10.6") ||
            name === testProjectName("Tier_1", "D11.2") ||
            name === testProjectName("Tier_1", "D11.3") ||
            name === testProjectName("Tier_1", "D11.4") ||
            name === testProjectName("Tier_1", "D11.5") ||
            name === testProjectName("Tier_1", "D12.1") ||
            name === testProjectName("Tier_1", "D12.2") ||
            name === testProjectName("Tier_1", "D12.3") ||
            name === testProjectName("Tier_1", "D12.4") ||
            name === testProjectName("Tier_1", "D12.5") ||
            name === testProjectName("Tier_1", "MDS.1.1") ||
            name === testProjectName("Tier_1", "MDS.1.2") ||
            name === testProjectName("Tier_1", "MDS.1.3") ||
            name === TRAINING_OPEN_PROJECT ||
            name === TRAINING_SUBMITTED_PROJECT ||
            name === COMPETENCY_PROJECT ||
            name === SUPPORT_OPEN_PROJECT ||
            name === SUPPORT_FINAL_PROJECT ||
            name === HANDOVER_OPEN_PROJECT ||
            name === HANDOVER_SUBMITTED_PROJECT ||
            name === HANDED_OVER_PROJECT ||
            name === HANDED_OVER_EARLIER_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  asBuiltModification("locked"),
                  technicalAuthoring("locked"),
                  technicalDataPackage("locked"),
                  vaultLock("locked"),
                  lessonsLearned("locked"),
                  dispatchWaybill("locked"),
                  ...(name === testProjectName("Tier_1", "D11.3") ||
                  name === testProjectName("Tier_1", "D11.4") ||
                  name === testProjectName("Tier_1", "D11.5") ||
                  name === testProjectName("Tier_1", "D12.1") ||
                  name === testProjectName("Tier_1", "D12.2") ||
                  name === testProjectName("Tier_1", "D12.3") ||
                  name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === TRAINING_OPEN_PROJECT ||
                  name === TRAINING_SUBMITTED_PROJECT ||
                  name === COMPETENCY_PROJECT ||
                  name === SUPPORT_OPEN_PROJECT ||
                  name === SUPPORT_FINAL_PROJECT
                    ? [postTransitInspection("locked")]
                    : []),
                  ...(name === testProjectName("Tier_1", "D11.4") ||
                  name === testProjectName("Tier_1", "D11.5") ||
                  name === testProjectName("Tier_1", "D12.1") ||
                  name === testProjectName("Tier_1", "D12.2") ||
                  name === testProjectName("Tier_1", "D12.3") ||
                  name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === TRAINING_OPEN_PROJECT ||
                  name === TRAINING_SUBMITTED_PROJECT ||
                  name === COMPETENCY_PROJECT ||
                  name === SUPPORT_OPEN_PROJECT ||
                  name === SUPPORT_FINAL_PROJECT
                    ? [siteAcceptance("locked")]
                    : []),
                  ...(name === testProjectName("Tier_1", "D11.5") ||
                  name === testProjectName("Tier_1", "D12.1") ||
                  name === testProjectName("Tier_1", "D12.2") ||
                  name === testProjectName("Tier_1", "D12.3") ||
                  name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === TRAINING_OPEN_PROJECT ||
                  name === TRAINING_SUBMITTED_PROJECT ||
                  name === COMPETENCY_PROJECT ||
                  name === SUPPORT_OPEN_PROJECT ||
                  name === SUPPORT_FINAL_PROJECT
                    ? [handoverCertificate("locked")]
                    : []),
                  ...(name === HANDOVER_SUBMITTED_PROJECT
                    ? [handoverNotice("submitted")]
                    : []),
                  ...(name === HANDED_OVER_PROJECT ||
                  name === HANDED_OVER_EARLIER_PROJECT ||
                  name === testProjectName("Tier_1", "D12.1") ||
                  name === testProjectName("Tier_1", "D12.2") ||
                  name === testProjectName("Tier_1", "D12.3") ||
                  name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === TRAINING_OPEN_PROJECT ||
                  name === TRAINING_SUBMITTED_PROJECT ||
                  name === COMPETENCY_PROJECT ||
                  name === SUPPORT_OPEN_PROJECT ||
                  name === SUPPORT_FINAL_PROJECT
                    ? [handoverNotice("locked")]
                    : []),
                  // D10.6 and D11.5 locked, so Workbook 12 opened: D12.1
                  // for the LFE.
                  ...(name === testProjectName("Tier_1", "D12.1") ||
                  name === testProjectName("Tier_1", "D12.2") ||
                  name === testProjectName("Tier_1", "D12.3") ||
                  name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === TRAINING_OPEN_PROJECT ||
                  name === TRAINING_SUBMITTED_PROJECT ||
                  name === COMPETENCY_PROJECT ||
                  name === SUPPORT_OPEN_PROJECT ||
                  name === SUPPORT_FINAL_PROJECT
                    ? [finalBilling("locked")]
                    : []),
                  ...(name === TRAINING_SUBMITTED_PROJECT
                    ? [trainingSyllabus()]
                    : []),
                  // D12.1 locked by the PM, so D12.2 opened for the LFE.
                  ...(name === testProjectName("Tier_1", "D12.2") ||
                  name === testProjectName("Tier_1", "D12.3") ||
                  name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === COMPETENCY_PROJECT ||
                  name === SUPPORT_OPEN_PROJECT ||
                  name === SUPPORT_FINAL_PROJECT
                    ? [trainingSyllabus("locked")]
                    : []),
                  ...(name === COMPETENCY_PROJECT
                    ? competencyAssessments()
                    : []),
                  // Kojo Mensah's D12.2 locked, so D12.3 opened for the PM.
                  ...(name === testProjectName("Tier_1", "D12.3") ||
                  name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === SUPPORT_OPEN_PROJECT ||
                  name === SUPPORT_FINAL_PROJECT
                    ? competencyAssessments().filter(
                        (record) => record.state === "locked"
                      )
                    : []),
                  ...(name === SUPPORT_OPEN_PROJECT
                    ? [supportTracker("open")]
                    : []),
                  ...(name === SUPPORT_FINAL_PROJECT
                    ? [supportTracker("final")]
                    : []),
                  ...(name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3") ||
                  name === testProjectName("Tier_3", "D12.4") ||
                  name === testProjectName("Tier_3", "D12.5") ||
                  name === testProjectName("Tier_3", "MDS.1.1") ||
                  name === testProjectName("Tier_3", "MDS.1.2") ||
                  name === testProjectName("Tier_3", "MDS.1.3")
                    ? [
                        {
                          toolId: "D12.3",
                          cycle: 1,
                          state: "locked",
                          day: 220,
                          payload: {
                            windowStart: "2027-07-01",
                            clientContact: "Akua Mensah",
                            supportLead: staffWith("PM").name,
                            tickets: [],
                            escalationCheck: "No",
                            finalWeek: "Yes",
                          },
                        } satisfies SeedRecord,
                      ]
                    : []),
                  ...(name === testProjectName("Tier_1", "D12.4") ||
                  name === testProjectName("Tier_3", "D12.4")
                    ? [finalOperationalAudit()]
                    : []),
                  ...(name === testProjectName("Tier_1", "D12.5") ||
                  name === testProjectName("Tier_1", "MDS.1.1") ||
                  name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3")
                    ? [
                        {
                          ...finalOperationalAudit(),
                          state: "locked",
                        } satisfies SeedRecord,
                      ]
                    : []),
                  ...(name === testProjectName("Tier_1", "MDS.1.2") ||
                  name === testProjectName("Tier_1", "MDS.1.3")
                    ? [
                        {
                          ...contentFeed(),
                          state: "locked",
                        } satisfies SeedRecord,
                      ]
                    : []),
                  ...(name === testProjectName("Tier_1", "MDS.1.3")
                    ? [
                        {
                          toolId: "MDS.1.2",
                          cycle: 1,
                          state: "locked",
                          day: 246,
                          payload: {
                            campaignTheme: "Industrial reliability",
                            keyMessage:
                              "IMHOGEN turns waste into value with proven engineering.",
                            features: [
                              {
                                feature: "Dual-Shaft Torque",
                                benefit:
                                  "Shreds paper and plastics without jamming.",
                                sourceRef: "D9.4",
                              },
                              { feature: "", benefit: "", sourceRef: "" },
                              { feature: "", benefit: "", sourceRef: "" },
                            ],
                            mandatoryLink:
                              "https://www.imhogen.com/services/product",
                            buttonText: "See the product",
                            instructions: [
                              {
                                instruction: "Use 'Industrial' color palette.",
                              },
                              {
                                instruction:
                                  "Tag TCC-CIMET and KNUST in the post.",
                              },
                              { instruction: "" },
                            ],
                          },
                        } satisfies SeedRecord,
                      ]
                    : []),
                ]
              : []),
            // D11.1 locked by the LO, so D11.2 opened for the IO.
            ...(name === TRANSIT_OPEN_PROJECT ||
            name === TRANSIT_SUBMITTED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  dispatchWaybill("locked"),
                  postTransitInspection(
                    name === TRANSIT_SUBMITTED_PROJECT ? "submitted" : "damaged"
                  ),
                ]
              : []),
            // D11.2 locked by the QA, so D11.3 opened for the Field
            // Engineer.
            ...(name === ACCEPTANCE_OPEN_PROJECT ||
            name === ACCEPTANCE_SUBMITTED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  dispatchWaybill("locked"),
                  postTransitInspection("locked"),
                  ...(name === ACCEPTANCE_SUBMITTED_PROJECT
                    ? [siteAcceptance()]
                    : []),
                ]
              : []),
            // D11.1 locked and the target passed with nothing arrived: the
            // delivery page shows it overdue.
            ...(name === LATE_DELIVERY_PROJECT
              ? [release("locked"), deliveryNotice("locked"), lateWaybill()]
              : []),
            // Every Workbook 11 tool locked: handed over and final billing
            // authorized.
            ...(name === BILLED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  dispatchWaybill("locked"),
                  postTransitInspection("locked"),
                  siteAcceptance("locked"),
                  handoverCertificate("locked"),
                  finalBilling("locked"),
                ]
              : []),
            // D11.4 locked by the HE, so D11.5 opened for the FO.
            ...(name === BILLING_OPEN_PROJECT ||
            name === BILLING_SUBMITTED_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  dispatchWaybill("locked"),
                  postTransitInspection("locked"),
                  siteAcceptance("locked"),
                  handoverCertificate("locked"),
                  ...(name === BILLING_SUBMITTED_PROJECT
                    ? [finalBilling()]
                    : []),
                ]
              : []),
            // D11.3 locked by the client, so D11.4 opened for the LO.
            ...(name === CERTIFICATE_OPEN_PROJECT ||
            name === CERTIFICATE_CLIENT_PROJECT ||
            name === CERTIFICATE_HE_PROJECT
              ? [
                  release("locked"),
                  deliveryNotice("locked"),
                  dispatchWaybill("locked"),
                  postTransitInspection("locked"),
                  siteAcceptance("locked"),
                  ...(name === CERTIFICATE_CLIENT_PROJECT
                    ? [handoverCertificate("submitted")]
                    : []),
                  ...(name === CERTIFICATE_HE_PROJECT
                    ? [handoverCertificate("clientSigned")]
                    : []),
                ]
              : []),
            ...(name === VISUAL_PASSED_PROJECT ||
            name === AUDIT_SUBMITTED_PROJECT ||
            name === AUDIT_PASSED_PROJECT ||
            name === LOAD_FAILED_PROJECT ||
            name === NCR_SUBMITTED_PROJECT ||
            name === NCR_DECIDED_PROJECT ||
            name === REWORK_SUBMITTED_PROJECT ||
            name === REWORK_TAGGED_PROJECT ||
            name === REWORK_APPROVED_PROJECT
              ? [visualRun(1, "locked")]
              : []),
            ...(name === VISUAL_PASSED_PROJECT ? [auditRun(1, "draft")] : []),
            ...(name === AUDIT_SUBMITTED_PROJECT
              ? [auditRun(1, "submitted")]
              : []),
            ...(name === AUDIT_PASSED_PROJECT ||
            name === LOAD_FAILED_PROJECT ||
            name === NCR_SUBMITTED_PROJECT ||
            name === NCR_DECIDED_PROJECT ||
            name === REWORK_SUBMITTED_PROJECT ||
            name === REWORK_TAGGED_PROJECT ||
            name === REWORK_APPROVED_PROJECT
              ? [auditRun(1, "locked")]
              : []),
            ...(name === AUDIT_PASSED_PROJECT ? [loadRun(1, "draft")] : []),
            ...(name === LOAD_FAILED_PROJECT ||
            name === NCR_SUBMITTED_PROJECT ||
            name === NCR_DECIDED_PROJECT ||
            name === REWORK_SUBMITTED_PROJECT ||
            name === REWORK_TAGGED_PROJECT ||
            name === REWORK_APPROVED_PROJECT
              ? [loadRun(1, "locked")]
              : []),
            ...(name === LOAD_FAILED_PROJECT ? [ncr("D9.4", "draft")] : []),
            ...(name === NCR_SUBMITTED_PROJECT
              ? [ncr("D9.4", "submitted")]
              : []),
            ...(name === NCR_DECIDED_PROJECT ||
            name === REWORK_SUBMITTED_PROJECT ||
            name === REWORK_TAGGED_PROJECT ||
            name === REWORK_APPROVED_PROJECT
              ? [ncr("D9.4", "locked")]
              : []),
            ...(name === NCR_DECIDED_PROJECT ? [rework("draft")] : []),
            ...(name === REWORK_SUBMITTED_PROJECT ? [rework("submitted")] : []),
            ...(name === REWORK_TAGGED_PROJECT ? [rework("tagged")] : []),
            ...(name === REWORK_APPROVED_PROJECT
              ? [rework("locked"), loadRun(2, "draft")]
              : []),
          ]
        : []),
      ...(name === COMPLETION_READY_PROJECT ||
      name === COMPLETION_SUBMITTED_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("locked"),
            secondBatch(),
            inspection(1, "held"),
            inspection(2, "cleared"),
            ...(name === COMPLETION_SUBMITTED_PROJECT
              ? [completionNotice()]
              : []),
          ]
        : []),
      ...(name === TRAVELER_SUBMITTED_PROJECT
        ? [
            comparison("locked"),
            purchaseOrder("locked"),
            delivery("locked"),
            ...ordersDeliveredInFull(),
            inventoryLedger("locked"),
            routingTraveler("submitted"),
          ]
        : []),
    ]
  }

  return name === ENGINEER_BOOKED_PROJECT ||
    name === testProjectName("Tier_1", "D4.4")
    ? [notes, request, assignment]
    : []
}

// D2.14 locked where the advance has cleared: on the project whose 2.2
// receipt is sent, so D3.2 shows both milestones cleared, and on D4.1's
// test project, so D4.1 starts on its start date.
function advanceCleared(name: string): SeedRecord[] {
  return name === RECEIPT_SENT_PROJECT || inWorkbookFour(name)
    ? [{ toolId: "D2.14", state: "locked", day: 54, payload: stageD214() }]
    : []
}

// D3.2 as the FO keeps it on the project whose 2.2 receipt is sent: each
// milestone's expected trigger date, and the project Healthy.
function stageD32() {
  return payloadOf({
    paymentSchedule: [
      { sn: "2.1", expectedTriggerDate: "2026-12-06" },
      { sn: "2.2", expectedTriggerDate: "2026-12-20" },
      { sn: "2.3", expectedTriggerDate: "2027-03-15" },
    ],
    financialStatus: financialStatuses[0]!,
  })
}

// Every contract document found in the vault and signed off, which locked
// D2.13 and opened D2.14.
function stageD213() {
  return payloadOf({
    vault: vaultDocuments.map((row) => ({
      naming: row.naming,
      status: TASK_DONE,
    })),
    allPresent: "Yes",
    caSignature: {
      signedBy: "role:CA",
      signedAt: "2026-12-10T10:00:00.000Z",
    },
  })
}

// The executed contract filed and the advance invoice issued, which the PM
// approved, locking D2.12 and opening D2.13 and Workbook 3, on 9 Dec 2026,
// or `invoiceDate`. The seed's files are web links, as its contract is; a
// paper signing has no certificate.
function stageD212(method: string, invoiceDate = "2026-12-09") {
  const digital = method === DIGITAL

  return payloadOf({
    platform: digital ? APP_PLATFORM : SCAN,
    executedPdf: "https://utfs.io/f/imho-executed-contract-client-test-ltd",
    ...(digital && {
      auditCertificate: "https://utfs.io/f/imho-signing-log-client-test-ltd",
    }),
    financeTrigger: financeTasks.map((row) => ({ ...row, status: TASK_DONE })),
    invoiceNumber: "IMHO-INV26-ADV-010",
    invoiceDate,
    fullyExecuted: "Yes",
    caSignature: {
      signedBy: "role:CA",
      signedAt: "2026-12-09T10:00:00.000Z",
    },
  })
}

// The executed contract's payment terms, which the PM approved, locking D3.1
// and opening D3.3: 40% on signing (the advance, billed through D2.12), 40%
// on design approval and 20% on handover, each Amount Due stored as D3.1's
// submit stores it.
function stageD31(total: number) {
  const shares = [40, 40, 20]

  return payloadOf({
    paymentSchedule: termsMilestones.map((milestone, index) => ({
      milestone,
      percentage: shares[index]!,
      amountDue: (total * shares[index]!) / 100,
      clauseRef: `Section 3.3.${index + 1}`,
    })),
    complianceRules: complianceRules.map(({ category, term }, index) => ({
      category,
      term,
      clauseRef: `Section 4.${index + 1}`,
    })),
    accepted: "Yes",
    foSignature: {
      signedBy: "role:FO",
      signedAt: "2026-12-12T09:00:00.000Z",
    },
  })
}

// The PM's trigger for a milestone, the design approval, 2.2, unless
// another is named, signed and submitted; once approved, the FO's decision
// is on it too.
function stageD33(
  decided: boolean,
  milestone = "2.2 Fabrication Milestone (Design Approval)"
) {
  return payloadOf({
    milestone,
    proofOfCompletion: "https://utfs.io/f/imho-design-approval-client-test-ltd",
    clientAccepted: "Yes",
    openDisputes: "No",
    pmSignature: {
      signedBy: "role:PM",
      signedAt: "2026-12-20T09:00:00.000Z",
    },
    ...(decided && {
      actionTaken: PROCEED,
      financeOfficer: staffWith("FO").name,
      dateReceived: "2026-12-20",
    }),
  })
}

// The FO's invoice for 2.2, at D3.1's 40% of the project total plus 15% VAT,
// signed and submitted, which locked it with its sums stored. Once the PM
// sends it back, the same draft is open again with the FO's signature cleared.
function stageD34(total = 94400, reopened = false) {
  const milestone = total * 0.4
  const vat = milestone * 0.15

  const payload: JsonObject = {
    invoiceNumber: SEEDED_INVOICE,
    billingAddress: `${client.organisation}
Accra`,
    lineItems: [
      {
        description: "Fabrication Milestone (Design Approval) (40% Milestone)",
        quantity: 1,
        unitPrice: milestone,
        totalAmount: milestone,
      },
      {},
    ],
    subtotal: milestone,
    vat,
    totalAmountDue: milestone + vat,
    draftComplete: "Yes",
    generatedBy: staffWith("FO").name,
    dateDrafted: "2026-12-22",
  }

  if (!reopened) {
    payload.foSignature = {
      signedBy: "role:FO",
      signedAt: "2026-12-22T09:00:00.000Z",
    }
  }

  return payloadOf(payload)
}

// The check the PM failed on the sent-back project, and the reason the app
// writes on the draft when a review sends work back (@imhogen/engine/records/send-back).
const SENT_BACK_NOTE = "VAT should be 15% of the subtotal"

const SENT_BACK_REASON = `D3.5 sent it back: ${NO}. 2.2: ${SENT_BACK_NOTE}`

// The PM, as Head of Finance, checked 2.2's invoice at D3.5. With every check
// Passed, Yes and their signature lock it and open the approved invoice PDF.
// With one check Failed, No and their signature lock the review and send D3.4
// back to the FO; the conversion tasks stay Pending until an invoice is passed.
function stageD35(failed?: number) {
  return payloadOf({
    checklist: qualityChecks.map(({ point }, index) => ({
      point,
      status: index === failed ? FAIL : PASS,
      comments: index === failed ? SENT_BACK_NOTE : "",
    })),
    conversion: conversionTasks.map(({ task, assignee }) => ({
      task,
      assignee,
      status: failed === undefined ? INVOICE_DONE : PENDING,
    })),
    authorized: failed === undefined ? INVOICE_YES : NO,
    pmSignature: {
      signedBy: "role:PM",
      signedAt: "2026-12-24T09:00:00.000Z",
    },
  })
}

// The FO sent 2.2's approved invoice to the client at D3.6 on 24 Dec 2026,
// which started the 21-day payment clock and scheduled the reminder for
// 7 days before the due date.
function stageD36(
  name: string,
  amount = "GHS 43,424.00",
  dueDate = "2027-01-14"
) {
  return payloadOf({
    sentTo: client.email,
    ccBcc: loginFor("PM"),
    subject: `IMHO GEN Invoice ${SEEDED_INVOICE} - ${name}`,
    dateSent: addDays(dueDate, -21)!,
    timeSent: "10:00",
    paymentDueDate: dueDate,
    script: transmittedScript({
      clientName: client.organisation,
      milestone: "Fabrication Milestone (Design Approval)",
      invoiceNumber: SEEDED_INVOICE,
      amount,
      dueDate,
      windowDays: 21,
      bankName: companyBank.bankName,
    }),
    paymentClockStarted: "Yes",
    reminderScheduled: "Yes",
  })
}

// Two days the FO checked the bank after sending 2.2's invoice and found no
// payment, newest first, as D3.7 keeps them under Earlier Checks.
function earlierBankChecks(): JsonObject[] {
  return ["2026-12-29", "2026-12-28"].map((day) => ({
    dateOfCheck: day,
    timeOfCheck: "09:15",
    checkingOfficer: staffWith("FO").name,
    fundsDeposited: NO,
    actionRequired: CONTINUE_WAITING,
  }))
}

// The FO's check on 30 Dec 2026 that found the client's deposit for 2.2 and
// proceeded to D3.8: `deposited` against the invoice's `expected` total.
function stageD37(deposited: number, expected: number) {
  const variance = Math.round((deposited - expected) * 100) / 100

  return payloadOf({
    checkingOfficer: staffWith("FO").name,
    dateOfCheck: "2026-12-30",
    timeOfCheck: "09:15",
    accountChecked: accountChecked(),
    fundsDeposited: FUNDS_YES,
    amountDeposited: deposited,
    reference: `TRF FROM ${client.organisation.toUpperCase()} - ${SEEDED_INVOICE}`,
    valueDate: "2026-12-30",
    amountMatches: variance === 0 ? FUNDS_YES : NO,
    expectedAmount: expected,
    variance,
    actionRequired: BANK_PROCEED,
    foSignature: {
      signedBy: "role:FO",
      signedAt: "2026-12-30T09:15:00.000Z",
    },
    signedDate: "2026-12-30",
  })
}

// The running count the seeded D3.4's invoice number takes. The seed keeps
// the count past it, so the next invoice drafted takes the number after.
export const seededInvoice = { period: "26", value: 1 }

const SEEDED_INVOICE = formatNumber(
  sequences.invoice,
  seededInvoice.period,
  seededInvoice.value
)

// The running count the seeded D3.9's receipt number takes, kept past it the
// same way, so the next receipt takes the number after.
export const seededReceipt = { period: "26", value: 1 }

const SEEDED_RECEIPT = formatNumber(
  sequences.receipt,
  seededReceipt.period,
  seededReceipt.value
)

// The FO reconciled 2.2's payment at D3.8 on 31 Dec 2026, the funds fully
// accounted for, and the PM approved it: `cleared` against the invoice's
// `expected` total, as the 30 Dec deposit logged it.
function stageD38(cleared: number, expected: number) {
  return payloadOf({
    ...matchingOf(expected, [
      {
        fundsDeposited: FUNDS_YES,
        amountDeposited: cleared,
        valueDate: "2026-12-30",
      },
    ]),
    fundsAccounted: RECONCILED_YES,
    accounting: accountingTasks.map((task) => ({
      ...task,
      status: ACCOUNTING_DONE,
    })),
    readyForReceipt: RECONCILED_YES,
    foSignature: {
      signedBy: "role:FO",
      signedAt: "2026-12-31T09:00:00.000Z",
    },
    signedDate: "2026-12-31",
  })
}

// The FO sent 2.2's receipt to the client at D3.9 on 2 Jan 2027, paid by
// bank transfer.
function stageD39(received = 43424) {
  return payloadOf({
    receiptNumber: SEEDED_RECEIPT,
    dateIssued: "2027-01-02",
    timeSent: "10:00",
    receivedFrom: client.organisation,
    paymentMethod: BANK_TRANSFER,
    amountReceived: received,
    script: receiptScriptFor({
      clientName: client.organisation,
      amount: ghs(received),
      invoiceNumber: SEEDED_INVOICE,
    }),
    receiptAttached: "Yes",
  })
}

// The FO's D3.10 for 2.2, submitted on 4 Jan 2027 with no holds, the
// tracking database updated and Phase 3 authorized; `signed` once the PM
// signed it as Head of Finance on 5 Jan, which marks the PM's task Done.
function stageD310(signed: boolean) {
  return payloadOf({
    financialHolds: "No",
    phaseAuthorized: "Phase 3: Final Handover (System Delivery)",
    routingTasks: routingTasks.map((task, index) => ({
      ...task,
      status: index === 0 || signed ? ROUTING_DONE : ROUTING_PENDING,
    })),
    authorized: "Yes",
    ...(signed && {
      hofSignature: {
        signedBy: "role:PM",
        signedAt: "2027-01-05T09:00:00.000Z",
      },
    }),
  })
}

// 14 days before the seed runs: the due date of an overdue 2.2 invoice.
const overdueSince = addDays(new Date().toISOString().slice(0, 10), -14)!

// The D3.11 the app opened for 2.2's overdue invoice, with the FO's
// follow-ups: `logged` has 2.1 and 2.2 done and the revised invoice
// answered No; `submitted` has every step logged and the halt answered Yes;
// `signed` is that, signed by the PM as Head of Finance, keeping the figures
// it showed on `outstanding`.
function stageD311(
  stage: "empty" | "logged" | "submitted" | "signed",
  outstanding = 43424
) {
  if (stage === "empty") {
    return {}
  }

  const done = stage === "logged" ? 2 : 4

  return payloadOf({
    escalationLog: escalationSteps.map((step, index) => ({
      ...step,
      ...(index < done && {
        dateExecuted: addDays(overdueSince, [-7, 1, 7, 14][index]!)!,
        notes: [
          "Acknowledged by client",
          "No response",
          "Client stated waiting on internal signatures",
          "Project officially paused",
        ][index]!,
      }),
    })),
    revisedInvoice: OVERDUE_NO,
    ...(stage !== "logged" && {
      escalated: OVERDUE_YES,
      haltWork: OVERDUE_YES,
    }),
    ...(stage === "signed" && {
      originalDueDate: overdueSince,
      daysOverdue: shownDays(14),
      outstandingBalance: outstanding,
      penaltyRate: "2% Monthly Interest on outstanding balance",
      penaltyAccrued: penaltyOf(2, outstanding, 14),
      hofSignature: {
        signedBy: "role:PM",
        signedAt: `${overdueSince}T09:00:00.000Z`,
      },
    }),
  })
}

// The first payment milestone cycle: D3.3 for 2.2 waiting for the FO, or
// approved by them, which opens D3.4 for 2.2, as on the D3.4 test
// projects; on the invoiced project, D3.4 for 2.2 locked and D3.3 for 2.3
// approved, which opens D3.4 for 2.3; on the approved project, D3.5 for
// 2.2 locked too, on the sent-back project that D3.5 failed and D3.4 is a
// draft for the FO again, and on the D3.5 test projects, D3.4 locked for
// the Head of Finance to approve.
function billingCycle(name: string): SeedRecord[] {
  const approved: SeedRecord = {
    toolId: "D3.3",
    cycle: 1,
    state: "locked",
    day: 60,
    payload: stageD33(true),
  }

  const invoice = (total = 94400): SeedRecord => ({
    toolId: "D3.4",
    cycle: 1,
    state: "locked",
    day: 62,
    payload: stageD34(total),
  })

  if (name === INVOICE_DRAFTED_PROJECT) {
    return [
      approved,
      invoice(),
      {
        toolId: "D3.3",
        cycle: 2,
        state: "locked",
        day: 64,
        payload: stageD33(true, "2.3 Final Handover (System Delivery)"),
      },
    ]
  }

  const passed = (): SeedRecord => ({
    toolId: "D3.5",
    cycle: 1,
    state: "locked",
    day: 64,
    payload: stageD35(),
  })

  if (name === INVOICE_APPROVED_PROJECT) {
    return [approved, invoice(), passed()]
  }

  if (name === INVOICE_SENT_PROJECT) {
    return [
      approved,
      invoice(),
      passed(),
      {
        toolId: "D3.6",
        cycle: 1,
        state: "locked",
        day: 65,
        payload: stageD36(name),
      },
    ]
  }

  const transmitted = (amount?: string, dueDate?: string): SeedRecord => ({
    toolId: "D3.6",
    cycle: 1,
    state: "locked",
    day: 65,
    payload: stageD36(name, amount, dueDate),
  })

  // 2.2's invoice fell due unpaid, so the app opened D3.11 for 2.2.
  const overdue = (
    stage: Parameters<typeof stageD311>[0],
    total?: number,
    amount?: string,
    outstanding?: number
  ): SeedRecord[] => [
    approved,
    invoice(total),
    passed(),
    transmitted(amount, overdueSince),
    {
      toolId: "D3.11",
      cycle: 1,
      state:
        stage === "signed"
          ? "locked"
          : stage === "submitted"
            ? "submitted"
            : "draft",
      day: 70,
      payload: stageD311(stage, outstanding),
    },
  ]

  if (name === testProjectName("Tier_1", "D3.11")) {
    return overdue("empty")
  }

  if (name === testProjectName("Tier_3", "D3.11")) {
    return overdue("empty", 60000, "GHS 27,600.00")
  }

  if (name === OVERDUE_LOGGED_PROJECT) {
    return overdue("logged")
  }

  if (name === OVERDUE_SUBMITTED_PROJECT) {
    return overdue("submitted")
  }

  if (name === OVERDUE_HALTED_PROJECT) {
    return overdue("signed")
  }

  if (name === BANK_WAITING_PROJECT) {
    return [
      approved,
      invoice(),
      passed(),
      transmitted(),
      {
        toolId: "D3.7",
        cycle: 1,
        state: "draft",
        day: 67,
        payload: { earlierChecks: earlierBankChecks() },
      },
    ]
  }

  // The FO logged 2.2's payment at D3.7 and proceeded: in full on the D3.8
  // test projects, 15.00 short (bank fees) or half of it on the others.
  const proceeded = (deposited: number, expected = 43424): SeedRecord => ({
    toolId: "D3.7",
    cycle: 1,
    state: "locked",
    day: 67,
    payload: stageD37(deposited, expected),
  })

  // The PM approved 2.2's reconciliation at D3.8, which opens D3.9 for 2.2.
  const reconciled = (cleared = 43424, expected = 43424): SeedRecord => ({
    toolId: "D3.8",
    cycle: 1,
    state: "locked",
    day: 69,
    payload: stageD38(cleared, expected),
  })

  if (name === testProjectName("Tier_1", "D3.9")) {
    return [
      approved,
      invoice(),
      passed(),
      transmitted(),
      proceeded(43424),
      reconciled(),
    ]
  }

  if (name === testProjectName("Tier_3", "D3.9")) {
    return [
      approved,
      invoice(60000),
      passed(),
      transmitted("GHS 27,600.00"),
      proceeded(27600, 27600),
      reconciled(27600, 27600),
    ]
  }

  // The FO sent 2.2's receipt at D3.9, which opens D3.10 for 2.2.
  const receipted = (received = 43424): SeedRecord => ({
    toolId: "D3.9",
    cycle: 1,
    state: "locked",
    day: 71,
    payload: stageD39(received),
  })

  if (name === testProjectName("Tier_1", "D3.10")) {
    return [
      approved,
      invoice(),
      passed(),
      transmitted(),
      proceeded(43424),
      reconciled(),
      receipted(),
    ]
  }

  if (name === testProjectName("Tier_3", "D3.10")) {
    return [
      approved,
      invoice(60000),
      passed(),
      transmitted("GHS 27,600.00"),
      proceeded(27600, 27600),
      reconciled(27600, 27600),
      receipted(27600),
    ]
  }

  // T3.D4.8a's test project, where D3.10 is signed, which opens Workbook 4
  // on Tier 3, and D7.1's, D7.2's and D7.3's, where T3.D4.8a is locked too.
  if (
    name === testProjectName("Tier_3", "T3.D4.8a") ||
    name === testProjectName("Tier_3", "D7.1") ||
    name === testProjectName("Tier_3", "D7.2") ||
    name === testProjectName("Tier_3", "D7.3") ||
    name === testProjectName("Tier_3", "D7.4") ||
    name === testProjectName("Tier_3", "D7.5") ||
    name === testProjectName("Tier_3", "D7.6") ||
    name === testProjectName("Tier_3", "D7.7") ||
    name === testProjectName("Tier_3", "D8.2") ||
    name === testProjectName("Tier_3", "D8.3") ||
    name === testProjectName("Tier_3", "D8.1") ||
    name === testProjectName("Tier_3", "D8.4") ||
    name === testProjectName("Tier_3", "D8.5") ||
    name === testProjectName("Tier_3", "D8.6") ||
    name === testProjectName("Tier_3", "D9.1") ||
    name === testProjectName("Tier_3", "D9.2") ||
    name === testProjectName("Tier_3", "D9.3") ||
    name === testProjectName("Tier_3", "D9.4") ||
    name === testProjectName("Tier_3", "D9.5") ||
    name === testProjectName("Tier_3", "D9.6") ||
    name === testProjectName("Tier_3", "D9.7") ||
    name === testProjectName("Tier_3", "D9.8") ||
    name === testProjectName("Tier_3", "D10.1") ||
    name === testProjectName("Tier_3", "D10.2") ||
    name === testProjectName("Tier_3", "D10.3") ||
    name === testProjectName("Tier_3", "D10.4") ||
    name === testProjectName("Tier_3", "D10.5") ||
    name === testProjectName("Tier_3", "D11.1") ||
    name === testProjectName("Tier_3", "D10.6") ||
    name === testProjectName("Tier_3", "D11.2") ||
    name === testProjectName("Tier_3", "D11.3") ||
    name === testProjectName("Tier_3", "D11.4") ||
    name === testProjectName("Tier_3", "D11.5") ||
    name === testProjectName("Tier_3", "D12.1") ||
    name === testProjectName("Tier_3", "D12.2") ||
    name === testProjectName("Tier_3", "D12.3") ||
    name === testProjectName("Tier_3", "D12.4") ||
    name === testProjectName("Tier_3", "D12.5") ||
    name === testProjectName("Tier_3", "MDS.1.1") ||
    name === testProjectName("Tier_3", "MDS.1.2") ||
    name === testProjectName("Tier_3", "MDS.1.3")
  ) {
    return [
      approved,
      invoice(60000),
      passed(),
      transmitted("GHS 27,600.00"),
      proceeded(27600, 27600),
      reconciled(27600, 27600),
      receipted(27600),
      {
        toolId: "D3.10",
        cycle: 1,
        state: "locked",
        day: 74,
        payload: stageD310(true),
      },
    ]
  }

  if (
    name === UNBLOCK_SUBMITTED_PROJECT ||
    name === UNBLOCK_APPROVED_PROJECT ||
    inWorkbookFour(name)
  ) {
    const signed = name !== UNBLOCK_SUBMITTED_PROJECT

    return [
      approved,
      invoice(),
      passed(),
      transmitted(),
      proceeded(43424),
      reconciled(),
      receipted(),
      {
        toolId: "D3.10",
        cycle: 1,
        state: signed ? "locked" : "submitted",
        day: signed ? 74 : 73,
        payload: stageD310(signed),
      },
    ]
  }

  if (name === RECEIPT_SENT_PROJECT) {
    return [
      approved,
      invoice(),
      passed(),
      transmitted(),
      proceeded(43424),
      reconciled(),
      receipted(),
      { toolId: "D3.2", state: "draft", day: 72, payload: stageD32() },
    ]
  }

  if (name === testProjectName("Tier_1", "D3.8")) {
    return [approved, invoice(), passed(), transmitted(), proceeded(43424)]
  }

  if (name === testProjectName("Tier_3", "D3.8")) {
    return [
      approved,
      invoice(60000),
      passed(),
      transmitted("GHS 27,600.00"),
      proceeded(27600, 27600),
    ]
  }

  if (name === BANK_FEE_PROJECT) {
    return [approved, invoice(), passed(), transmitted(), proceeded(43409)]
  }

  if (name === HALF_PAID_PROJECT) {
    return [approved, invoice(), passed(), transmitted(), proceeded(21712)]
  }

  if (name === testProjectName("Tier_1", "D3.7")) {
    return [approved, invoice(), passed(), transmitted()]
  }

  if (name === testProjectName("Tier_3", "D3.7")) {
    return [approved, invoice(60000), passed(), transmitted("GHS 27,600.00")]
  }

  if (name === testProjectName("Tier_1", "D3.6")) {
    return [approved, invoice(), passed()]
  }

  if (name === testProjectName("Tier_3", "D3.6")) {
    return [approved, invoice(60000), passed()]
  }

  if (name === INVOICE_SENT_BACK_PROJECT) {
    return [
      approved,
      {
        toolId: "D3.5",
        cycle: 1,
        state: "locked",
        day: 64,
        payload: stageD35(1),
      },
      {
        toolId: "D3.4",
        cycle: 1,
        state: "draft",
        day: 62,
        payload: stageD34(94400, true),
        sentBackReason: SENT_BACK_REASON,
      },
    ]
  }

  if (
    name === testProjectName("Tier_1", "D3.4") ||
    name === testProjectName("Tier_3", "D3.4")
  ) {
    return [approved]
  }

  if (name === testProjectName("Tier_1", "D3.5")) {
    return [approved, invoice()]
  }

  if (name === testProjectName("Tier_3", "D3.5")) {
    return [approved, invoice(60000)]
  }

  if (name === TRIGGER_WAITING_PROJECT) {
    return [
      {
        toolId: "D3.3",
        cycle: 1,
        state: "submitted",
        day: 60,
        payload: stageD33(false),
      },
    ]
  }

  return name === TRIGGER_APPROVED_PROJECT
    ? [
        {
          toolId: "D3.3",
          cycle: 1,
          state: "locked",
          day: 60,
          payload: stageD33(true),
        },
      ]
    : []
}

function tier1Records(name: string): SeedRecord[] {
  const stage = stageOf(name)
  const files = stageFiles(stage)

  return [
    { toolId: "D1.1", state: "locked", day: 0, payload: d11(files) },
    {
      toolId: "D1.2",
      state: "locked",
      day: 1,
      payload: d12(files, stageTriage, "Proceed to D1.3"),
    },
    { toolId: "D1.3", state: "locked", day: 2, payload: stageD13(stage) },
    { toolId: "D1.4", state: "locked", day: 3, payload: stageD14(stage) },
    { toolId: "D1.5", state: "locked", day: 4, payload: stageD15(stage) },
    { toolId: "D1.6", state: "locked", day: 5, payload: stageD16(stage) },
    { toolId: "D1.7", state: "locked", day: 7, payload: stageD17(stage) },
    { toolId: "D1.8", state: "locked", day: 9, payload: stageD18() },
    { toolId: "D1.9", state: "locked", day: 11, payload: stageD19() },
    { toolId: "D1.10", state: "locked", day: 13, payload: stageD110() },
    { toolId: "D1.11", state: "locked", day: 15, payload: stageD111() },
    { toolId: "D1.12", state: "locked", day: 17, payload: stageD112() },
    { toolId: "D1.13", state: "locked", day: 20, payload: stageD113() },
    { toolId: "D1.14", state: "locked", day: 23, payload: stageD114() },
    { toolId: "D1.15", state: "locked", day: 25, payload: stageD115() },
    {
      toolId: "D1.16",
      state: "locked",
      day: 27,
      payload: stageD116("D1.15"),
    },
    { toolId: "D2.1", state: "locked", day: 29, payload: stageD21() },
    { toolId: "D2.2", state: "locked", day: 31, payload: stageD22() },
    { toolId: "D2.3", state: "locked", day: 33, payload: stageD23() },
    { toolId: "D2.4", state: "locked", day: 35, payload: stageD24() },
    { toolId: "D2.5", state: "locked", day: 37, payload: stageD25() },
    {
      toolId: "D2.6",
      state: "locked",
      day: 39,
      payload: stageD26("GHS 94,400.00", "GHS 90,000.00"),
    },
    {
      toolId: "D2.7",
      state: "locked",
      day: 41,
      payload: stageD27(
        name,
        name === ACCEPTED_AS_IS_PROJECT ? ACCEPTED_AS_IS : REQUESTED_NEGOTIATION
      ),
    },
    ...negotiated(name, 43, "GHS 90,000.00"),
    ...advanceCleared(name),
    { toolId: "D3.1", state: "locked", day: 55, payload: stageD31(94400) },
    ...billingCycle(name),
    ...teamRecords(name),
  ]
}

function tier3Records(name: string): SeedRecord[] {
  const stage = stageOf(name)
  const files = stageFiles(stage)

  return [
    { toolId: "D1.1", state: "locked", day: 0, payload: d11(files) },
    {
      toolId: "D1.2",
      state: "locked",
      day: 1,
      payload: d12(files, stageTriage, "Proceed to D1.3"),
    },
    { toolId: "T3.D1.3a", state: "locked", day: 2, payload: stageT3Intake },
    { toolId: "D1.4", state: "locked", day: 3, payload: stageD14(stage) },
    { toolId: "T3.D1.8a", state: "locked", day: 6, payload: stageT3D18a() },
    { toolId: "D1.9", state: "locked", day: 8, payload: stageD19() },
    { toolId: "D1.10", state: "locked", day: 10, payload: stageD110() },
    { toolId: "D1.11", state: "locked", day: 12, payload: stageD111() },
    { toolId: "D1.12", state: "locked", day: 14, payload: stageD112() },
    { toolId: "D1.13", state: "locked", day: 17, payload: stageD113() },
    { toolId: "D1.14", state: "locked", day: 20, payload: stageD114() },
    {
      toolId: "T3.D1.15a",
      state: "locked",
      day: 22,
      payload: stageT3D115a(),
    },
    {
      toolId: "D1.16",
      state: "locked",
      day: 24,
      payload: stageD116("T3.D1.15a"),
    },
    { toolId: "D2.1", state: "locked", day: 26, payload: stageD21() },
    { toolId: "T3.D2.2a", state: "locked", day: 28, payload: stageT3D22a() },
    { toolId: "D2.3", state: "locked", day: 30, payload: stageD23() },
    { toolId: "D2.4", state: "locked", day: 32, payload: stageD24() },
    { toolId: "D2.5", state: "locked", day: 34, payload: stageD25() },
    {
      toolId: "D2.6",
      state: "locked",
      day: 36,
      payload: stageD26("GHS 60,000.00", "GHS 57,000.00"),
    },
    { toolId: "D2.7", state: "locked", day: 38, payload: stageD27(name) },
    ...negotiated(name, 40, "GHS 57,000.00"),
    { toolId: "D3.1", state: "locked", day: 52, payload: stageD31(60000) },
    ...billingCycle(name),
    ...([
      testProjectName("Tier_3", "D7.1"),
      testProjectName("Tier_3", "D7.2"),
      testProjectName("Tier_3", "D7.3"),
      testProjectName("Tier_3", "D7.4"),
      testProjectName("Tier_3", "D7.5"),
      testProjectName("Tier_3", "D7.6"),
      testProjectName("Tier_3", "D7.7"),
      testProjectName("Tier_3", "D8.2"),
      testProjectName("Tier_3", "D8.3"),
      testProjectName("Tier_3", "D8.1"),
      testProjectName("Tier_3", "D8.4"),
      testProjectName("Tier_3", "D8.5"),
      testProjectName("Tier_3", "D8.6"),
      testProjectName("Tier_3", "D9.1"),
      testProjectName("Tier_3", "D9.2"),
      testProjectName("Tier_3", "D9.3"),
      testProjectName("Tier_3", "D9.4"),
      testProjectName("Tier_3", "D9.5"),
      testProjectName("Tier_3", "D9.6"),
      testProjectName("Tier_3", "D9.7"),
      testProjectName("Tier_3", "D9.8"),
      testProjectName("Tier_3", "D10.1"),
      testProjectName("Tier_3", "D10.2"),
      testProjectName("Tier_3", "D10.3"),
      testProjectName("Tier_3", "D10.4"),
      testProjectName("Tier_3", "D10.5"),
      testProjectName("Tier_3", "D11.1"),
      testProjectName("Tier_3", "D10.6"),
      testProjectName("Tier_3", "D11.2"),
      testProjectName("Tier_3", "D11.3"),
      testProjectName("Tier_3", "D11.4"),
      testProjectName("Tier_3", "D11.5"),
      testProjectName("Tier_3", "D12.1"),
      testProjectName("Tier_3", "D12.2"),
      testProjectName("Tier_3", "D12.3"),
      testProjectName("Tier_3", "D12.4"),
    ].includes(name)
      ? [
          {
            toolId: "T3.D4.8a",
            state: "locked",
            day: 76,
            payload: stageT3D48a(),
          } satisfies SeedRecord,
        ]
      : []),
    ...([
      testProjectName("Tier_3", "D7.2"),
      testProjectName("Tier_3", "D7.3"),
      testProjectName("Tier_3", "D7.4"),
      testProjectName("Tier_3", "D7.5"),
      testProjectName("Tier_3", "D7.6"),
      testProjectName("Tier_3", "D7.7"),
      testProjectName("Tier_3", "D8.2"),
      testProjectName("Tier_3", "D8.3"),
      testProjectName("Tier_3", "D8.1"),
      testProjectName("Tier_3", "D8.4"),
      testProjectName("Tier_3", "D8.5"),
      testProjectName("Tier_3", "D8.6"),
      testProjectName("Tier_3", "D9.1"),
      testProjectName("Tier_3", "D9.2"),
      testProjectName("Tier_3", "D9.3"),
      testProjectName("Tier_3", "D9.4"),
      testProjectName("Tier_3", "D9.5"),
      testProjectName("Tier_3", "D9.6"),
      testProjectName("Tier_3", "D9.7"),
      testProjectName("Tier_3", "D9.8"),
      testProjectName("Tier_3", "D10.1"),
      testProjectName("Tier_3", "D10.2"),
      testProjectName("Tier_3", "D10.3"),
      testProjectName("Tier_3", "D10.4"),
      testProjectName("Tier_3", "D10.5"),
      testProjectName("Tier_3", "D11.1"),
      testProjectName("Tier_3", "D10.6"),
      testProjectName("Tier_3", "D11.2"),
      testProjectName("Tier_3", "D11.3"),
      testProjectName("Tier_3", "D11.4"),
      testProjectName("Tier_3", "D11.5"),
      testProjectName("Tier_3", "D12.1"),
      testProjectName("Tier_3", "D12.2"),
      testProjectName("Tier_3", "D12.3"),
      testProjectName("Tier_3", "D12.4"),
    ].includes(name)
      ? [
          {
            toolId: "D7.1",
            state: "locked",
            day: 80,
            payload: stageD71Signed(),
          } satisfies SeedRecord,
        ]
      : []),
    ...([
      testProjectName("Tier_3", "D7.3"),
      testProjectName("Tier_3", "D7.4"),
      testProjectName("Tier_3", "D7.5"),
      testProjectName("Tier_3", "D7.6"),
      testProjectName("Tier_3", "D7.7"),
      testProjectName("Tier_3", "D8.2"),
      testProjectName("Tier_3", "D8.3"),
      testProjectName("Tier_3", "D8.1"),
      testProjectName("Tier_3", "D8.4"),
      testProjectName("Tier_3", "D8.5"),
      testProjectName("Tier_3", "D8.6"),
      testProjectName("Tier_3", "D9.1"),
      testProjectName("Tier_3", "D9.2"),
      testProjectName("Tier_3", "D9.3"),
      testProjectName("Tier_3", "D9.4"),
      testProjectName("Tier_3", "D9.5"),
      testProjectName("Tier_3", "D9.6"),
      testProjectName("Tier_3", "D9.7"),
      testProjectName("Tier_3", "D9.8"),
      testProjectName("Tier_3", "D10.1"),
      testProjectName("Tier_3", "D10.2"),
      testProjectName("Tier_3", "D10.3"),
      testProjectName("Tier_3", "D10.4"),
      testProjectName("Tier_3", "D10.5"),
      testProjectName("Tier_3", "D11.1"),
      testProjectName("Tier_3", "D10.6"),
      testProjectName("Tier_3", "D11.2"),
      testProjectName("Tier_3", "D11.3"),
      testProjectName("Tier_3", "D11.4"),
      testProjectName("Tier_3", "D11.5"),
      testProjectName("Tier_3", "D12.1"),
      testProjectName("Tier_3", "D12.2"),
      testProjectName("Tier_3", "D12.3"),
      testProjectName("Tier_3", "D12.4"),
    ].includes(name)
      ? [
          {
            toolId: "D7.2",
            state: "locked",
            day: 82,
            payload: stageD72Signed(),
          } satisfies SeedRecord,
        ]
      : []),
    ...([
      testProjectName("Tier_3", "D7.4"),
      testProjectName("Tier_3", "D7.5"),
      testProjectName("Tier_3", "D7.6"),
      testProjectName("Tier_3", "D7.7"),
      testProjectName("Tier_3", "D8.2"),
      testProjectName("Tier_3", "D8.3"),
      testProjectName("Tier_3", "D8.1"),
      testProjectName("Tier_3", "D8.4"),
      testProjectName("Tier_3", "D8.5"),
      testProjectName("Tier_3", "D8.6"),
      testProjectName("Tier_3", "D9.1"),
      testProjectName("Tier_3", "D9.2"),
      testProjectName("Tier_3", "D9.3"),
      testProjectName("Tier_3", "D9.4"),
      testProjectName("Tier_3", "D9.5"),
      testProjectName("Tier_3", "D9.6"),
      testProjectName("Tier_3", "D9.7"),
      testProjectName("Tier_3", "D9.8"),
      testProjectName("Tier_3", "D10.1"),
      testProjectName("Tier_3", "D10.2"),
      testProjectName("Tier_3", "D10.3"),
      testProjectName("Tier_3", "D10.4"),
      testProjectName("Tier_3", "D10.5"),
      testProjectName("Tier_3", "D11.1"),
      testProjectName("Tier_3", "D10.6"),
      testProjectName("Tier_3", "D11.2"),
      testProjectName("Tier_3", "D11.3"),
      testProjectName("Tier_3", "D11.4"),
      testProjectName("Tier_3", "D11.5"),
      testProjectName("Tier_3", "D12.1"),
      testProjectName("Tier_3", "D12.2"),
      testProjectName("Tier_3", "D12.3"),
      testProjectName("Tier_3", "D12.4"),
    ].includes(name)
      ? signedRfqs()
      : []),
    ...(name === testProjectName("Tier_3", "D7.5")
      ? [comparison("locked"), purchaseOrder("draft")]
      : []),
    ...(name === testProjectName("Tier_3", "D7.6")
      ? [comparison("locked"), purchaseOrder("locked"), delivery("draft")]
      : []),
    ...(name === testProjectName("Tier_3", "D7.7")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
        ]
      : []),
    ...(name === testProjectName("Tier_3", "D8.2")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
        ]
      : []),
    ...(name === testProjectName("Tier_3", "D8.3")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          shiftChecklist(),
        ]
      : []),
    ...(name === testProjectName("Tier_3", "D8.5")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
        ]
      : []),
    ...(name === testProjectName("Tier_3", "D8.6")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
        ]
      : []),
    // Fabrication closed: D8.6 locked, so Workbook 9 opens.
    ...(name === testProjectName("Tier_3", "D9.1")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
        ]
      : []),
    // D9.1 locked, so the app started D9.2's Run 1.
    ...(name === testProjectName("Tier_3", "D9.2")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "draft"),
        ]
      : []),
    // D9.2's Run 1 locked, so the app started D9.3's Run 1.
    ...(name === testProjectName("Tier_3", "D9.3")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked"),
          auditRun(1, "draft"),
        ]
      : []),
    // D9.3's Run 1 locked, so the app started D9.4's Run 1.
    ...(name === testProjectName("Tier_3", "D9.4")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked"),
          auditRun(1, "locked"),
          loadRun(1, "draft"),
        ]
      : []),
    // D9.4's Run 1 locked with the base frame failing, so the app raised
    // its NCR.
    ...(name === testProjectName("Tier_3", "D9.5")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked"),
          auditRun(1, "locked"),
          loadRun(1, "locked"),
          ncr("D9.4", "draft"),
        ]
      : []),
    // The NCR for D9.4's base frame locked as REWORK, so the app started
    // its rework order.
    ...(name === testProjectName("Tier_3", "D9.6")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked"),
          auditRun(1, "locked"),
          loadRun(1, "locked"),
          ncr("D9.4", "locked"),
          rework("draft"),
        ]
      : []),
    // Every inspection's first run passed, so D9.7 opened.
    ...(name === testProjectName("Tier_3", "D9.7")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked"),
          auditRun(1, "locked"),
          loadRun(1, "locked", true),
          release("draft"),
        ]
      : []),
    // D9.7's certificate locked, so D9.8 opened.
    ...(name === testProjectName("Tier_3", "D9.8")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked", "Med"),
          ncr("D9.2", "locked", USE_AS_IS),
          auditRun(1, "locked"),
          loadRun(1, "locked", true),
          release("locked"),
        ]
      : []),
    // D9.8's delivery notice locked, so D10.1 opened.
    ...(name === testProjectName("Tier_3", "D10.1") ||
    name === testProjectName("Tier_3", "D11.1")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked", "Med"),
          ncr("D9.2", "locked", USE_AS_IS),
          auditRun(1, "locked"),
          loadRun(1, "locked", true),
          release("locked"),
          deliveryNotice("locked"),
        ]
      : []),
    // D10.1 locked by the LE, so D10.2 opened.
    ...(name === testProjectName("Tier_3", "D10.2")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked", "Med"),
          ncr("D9.2", "locked", USE_AS_IS),
          auditRun(1, "locked"),
          loadRun(1, "locked", true),
          release("locked"),
          deliveryNotice("locked"),
          asBuiltModification("locked"),
        ]
      : []),
    // D10.2 locked by the HE, so D10.3 opened.
    ...(name === testProjectName("Tier_3", "D10.3")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked", "Med"),
          ncr("D9.2", "locked", USE_AS_IS),
          auditRun(1, "locked"),
          loadRun(1, "locked", true),
          release("locked"),
          deliveryNotice("locked"),
          asBuiltModification("locked"),
          technicalAuthoring("locked"),
        ]
      : []),
    // D10.3 locked by the HE, so D10.4 opened.
    ...(name === testProjectName("Tier_3", "D10.4")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked", "Med"),
          ncr("D9.2", "locked", USE_AS_IS),
          auditRun(1, "locked"),
          loadRun(1, "locked", true),
          release("locked"),
          deliveryNotice("locked"),
          asBuiltModification("locked"),
          technicalAuthoring("locked"),
          technicalDataPackage("locked"),
        ]
      : []),
    // D10.4 locked by the HE, so D10.5 opened; with D10.5 and D11.1
    // locked too, D10.6.
    ...(name === testProjectName("Tier_3", "D10.5") ||
    name === testProjectName("Tier_3", "D10.6") ||
    name === testProjectName("Tier_3", "D11.2") ||
    name === testProjectName("Tier_3", "D11.3") ||
    name === testProjectName("Tier_3", "D11.4") ||
    name === testProjectName("Tier_3", "D11.5") ||
    name === testProjectName("Tier_3", "D12.1") ||
    name === testProjectName("Tier_3", "D12.2") ||
    name === testProjectName("Tier_3", "D12.3") ||
    name === testProjectName("Tier_3", "D12.4") ||
    name === testProjectName("Tier_3", "D12.5") ||
    name === testProjectName("Tier_3", "MDS.1.1") ||
    name === testProjectName("Tier_3", "MDS.1.2") ||
    name === testProjectName("Tier_3", "MDS.1.3")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          routingTraveler("locked"),
          inspection(1, "cleared"),
          lockedNotice(),
          qaChecklist("locked"),
          visualRun(1, "locked", "Med"),
          ncr("D9.2", "locked", USE_AS_IS),
          auditRun(1, "locked"),
          loadRun(1, "locked", true),
          release("locked"),
          deliveryNotice("locked"),
          asBuiltModification("locked"),
          technicalAuthoring("locked"),
          technicalDataPackage("locked"),
          vaultLock("locked"),
          ...(name === testProjectName("Tier_3", "D10.6") ||
          name === testProjectName("Tier_3", "D11.2") ||
          name === testProjectName("Tier_3", "D11.3") ||
          name === testProjectName("Tier_3", "D11.4") ||
          name === testProjectName("Tier_3", "D11.5") ||
          name === testProjectName("Tier_3", "D12.1") ||
          name === testProjectName("Tier_3", "D12.2") ||
          name === testProjectName("Tier_3", "D12.3") ||
          name === testProjectName("Tier_3", "D12.4") ||
          name === testProjectName("Tier_3", "D12.5") ||
          name === testProjectName("Tier_3", "MDS.1.1") ||
          name === testProjectName("Tier_3", "MDS.1.2") ||
          name === testProjectName("Tier_3", "MDS.1.3")
            ? [
                lessonsLearned("locked"),
                dispatchWaybill("locked"),
                ...(name === testProjectName("Tier_3", "D11.3") ||
                name === testProjectName("Tier_3", "D11.4") ||
                name === testProjectName("Tier_3", "D11.5") ||
                name === testProjectName("Tier_3", "D12.1") ||
                name === testProjectName("Tier_3", "D12.2") ||
                name === testProjectName("Tier_3", "D12.3") ||
                name === testProjectName("Tier_3", "D12.4") ||
                name === testProjectName("Tier_3", "D12.5") ||
                name === testProjectName("Tier_3", "MDS.1.1") ||
                name === testProjectName("Tier_3", "MDS.1.2") ||
                name === testProjectName("Tier_3", "MDS.1.3")
                  ? [postTransitInspection("locked")]
                  : []),
                ...(name === testProjectName("Tier_3", "D11.4") ||
                name === testProjectName("Tier_3", "D11.5") ||
                name === testProjectName("Tier_3", "D12.1") ||
                name === testProjectName("Tier_3", "D12.2") ||
                name === testProjectName("Tier_3", "D12.3") ||
                name === testProjectName("Tier_3", "D12.4") ||
                name === testProjectName("Tier_3", "D12.5") ||
                name === testProjectName("Tier_3", "MDS.1.1") ||
                name === testProjectName("Tier_3", "MDS.1.2") ||
                name === testProjectName("Tier_3", "MDS.1.3")
                  ? [siteAcceptance("locked")]
                  : []),
                ...(name === testProjectName("Tier_3", "D11.5") ||
                name === testProjectName("Tier_3", "D12.1") ||
                name === testProjectName("Tier_3", "D12.2") ||
                name === testProjectName("Tier_3", "D12.3") ||
                name === testProjectName("Tier_3", "D12.4") ||
                name === testProjectName("Tier_3", "D12.5") ||
                name === testProjectName("Tier_3", "MDS.1.1") ||
                name === testProjectName("Tier_3", "MDS.1.2") ||
                name === testProjectName("Tier_3", "MDS.1.3")
                  ? [handoverCertificate("locked")]
                  : []),
                ...(name === testProjectName("Tier_3", "D12.1") ||
                name === testProjectName("Tier_3", "D12.2") ||
                name === testProjectName("Tier_3", "D12.3") ||
                name === testProjectName("Tier_3", "D12.4") ||
                name === testProjectName("Tier_3", "D12.5") ||
                name === testProjectName("Tier_3", "MDS.1.1") ||
                name === testProjectName("Tier_3", "MDS.1.2") ||
                name === testProjectName("Tier_3", "MDS.1.3")
                  ? [
                      handoverNotice("locked", "Tier_3"),
                      finalBilling("locked", "Tier_3"),
                    ]
                  : []),
                ...(name === testProjectName("Tier_3", "D12.2") ||
                name === testProjectName("Tier_3", "D12.3") ||
                name === testProjectName("Tier_3", "D12.4") ||
                name === testProjectName("Tier_3", "D12.5") ||
                name === testProjectName("Tier_3", "MDS.1.1") ||
                name === testProjectName("Tier_3", "MDS.1.2") ||
                name === testProjectName("Tier_3", "MDS.1.3")
                  ? [trainingSyllabus("locked")]
                  : []),
                ...(name === testProjectName("Tier_3", "D12.3") ||
                name === testProjectName("Tier_3", "D12.4") ||
                name === testProjectName("Tier_3", "D12.5") ||
                name === testProjectName("Tier_3", "MDS.1.1") ||
                name === testProjectName("Tier_3", "MDS.1.2") ||
                name === testProjectName("Tier_3", "MDS.1.3")
                  ? competencyAssessments().filter(
                      (record) => record.state === "locked"
                    )
                  : []),
                ...(name === testProjectName("Tier_3", "D12.4")
                  ? [
                      {
                        toolId: "D12.3",
                        cycle: 1,
                        state: "locked",
                        day: 220,
                        payload: {
                          windowStart: "2027-07-01",
                          clientContact: "Akua Mensah",
                          supportLead: staffWith("PM").name,
                          tickets: [],
                          escalationCheck: "No",
                          finalWeek: "Yes",
                        },
                      } satisfies SeedRecord,
                      finalOperationalAudit(),
                    ]
                  : []),
                ...(name === testProjectName("Tier_3", "D12.5")
                  ? [
                      {
                        toolId: "D12.3",
                        cycle: 1,
                        state: "locked",
                        day: 220,
                        payload: {
                          windowStart: "2027-07-01",
                          clientContact: "Akua Mensah",
                          supportLead: staffWith("PM").name,
                          tickets: [],
                          escalationCheck: "No",
                          finalWeek: "Yes",
                        },
                      } satisfies SeedRecord,
                      {
                        ...finalOperationalAudit(),
                        state: "locked",
                      } satisfies SeedRecord,
                      projectLedgerClosure(),
                      contentFeed(),
                    ]
                  : []),
                ...(name === testProjectName("Tier_3", "MDS.1.1")
                  ? [
                      {
                        toolId: "D12.3",
                        cycle: 1,
                        state: "locked",
                        day: 220,
                        payload: {
                          windowStart: "2027-07-01",
                          clientContact: "Akua Mensah",
                          supportLead: staffWith("PM").name,
                          tickets: [],
                          escalationCheck: "No",
                          finalWeek: "Yes",
                        },
                      } satisfies SeedRecord,
                      {
                        ...finalOperationalAudit(),
                        state: "locked",
                      } satisfies SeedRecord,
                    ]
                  : []),
                ...(name === testProjectName("Tier_3", "MDS.1.2") ||
                name === testProjectName("Tier_3", "MDS.1.3")
                  ? [
                      {
                        toolId: "D12.3",
                        cycle: 1,
                        state: "locked",
                        day: 220,
                        payload: {
                          windowStart: "2027-07-01",
                          clientContact: "Akua Mensah",
                          supportLead: staffWith("PM").name,
                          tickets: [],
                          escalationCheck: "No",
                          finalWeek: "Yes",
                        },
                      } satisfies SeedRecord,
                      {
                        ...finalOperationalAudit(),
                        state: "locked",
                      } satisfies SeedRecord,
                      {
                        ...contentFeed(),
                        state: "locked",
                      } satisfies SeedRecord,
                    ]
                  : []),
                ...(name === testProjectName("Tier_3", "MDS.1.3")
                  ? [
                      {
                        toolId: "MDS.1.2",
                        cycle: 1,
                        state: "locked",
                        day: 246,
                        payload: {
                          campaignTheme: "Industrial reliability",
                          keyMessage:
                            "IMHOGEN turns waste into value with proven engineering.",
                          features: [
                            {
                              feature: "Dual-Shaft Torque",
                              benefit:
                                "Shreds paper and plastics without jamming.",
                              sourceRef: "D9.4",
                            },
                            { feature: "", benefit: "", sourceRef: "" },
                            { feature: "", benefit: "", sourceRef: "" },
                          ],
                          mandatoryLink:
                            "https://www.imhogen.com/services/product",
                          buttonText: "See the product",
                          instructions: [
                            { instruction: "Use 'Industrial' color palette." },
                            {
                              instruction:
                                "Tag TCC-CIMET and KNUST in the post.",
                            },
                            { instruction: "" },
                          ],
                        },
                      } satisfies SeedRecord,
                      visualContentManifest(),
                    ]
                  : []),
              ]
            : []),
        ]
      : []),
    ...(name === testProjectName("Tier_3", "D8.4")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
        ]
      : []),
    ...(name === testProjectName("Tier_3", "D8.1")
      ? [
          comparison("locked"),
          purchaseOrder("locked"),
          delivery("locked"),
          ...ordersDeliveredInFull(),
          inventoryLedger("locked"),
          shiftChecklist(),
          safetyBriefing("locked"),
        ]
      : []),
  ]
}

// Every tool built locked on the Locked projects. On the Unlocked ones only
// the client's web form exists, as a draft the client can still change, and
// every other tool opens empty.
function unlocked(name: string): SeedRecord[] {
  return [
    {
      toolId: "D1.1",
      state: "draft",
      day: 0,
      payload: d11(stageFiles(stageOf(name))),
    },
  ]
}

const signedBy = z.object({ signedBy: z.string() })

// The records before the tool being built, all locked, then the tool itself
// at the project's stage: not started, waiting for approval, or approved.
function toolRecords(project: SeedProject, stage: ToolStage): SeedRecord[] {
  const all =
    project.serviceTrack === "Tier_1"
      ? tier1Records(project.name)
      : tier3Records(project.name)

  const tool = currentToolFor(project.serviceTrack)
  const at = all.findIndex((record) => record.toolId === tool)
  const before = all.slice(0, at)

  if (stage === "open") {
    return before
  }

  const current = all[at]!

  if (stage === "locked") {
    return [...before, { ...current, state: stage }]
  }

  // Waiting for approval, so the approver has not signed yet.
  const approverSigns = `role:${approverOf(tool)}`

  return [
    ...before,
    {
      ...current,
      state: stage,
      payload: Object.fromEntries(
        Object.entries(current.payload).filter(
          ([, value]) =>
            signedBy.safeParse(value).data?.signedBy !== approverSigns
        )
      ),
    },
  ]
}

// A test project's records: the sample answers of every tool before its own,
// all locked, so its tool is open and starts from them.
function testRecords(project: SeedProject, toolId: string): SeedRecord[] {
  const route = routeOf(project.serviceTrack)
  const at = route.indexOf(toolId)

  const all =
    project.serviceTrack === "Tier_1"
      ? tier1Records(project.name)
      : tier3Records(project.name)

  // A tool only an app job opens keeps the empty draft the job opened, and
  // one whose records the app starts on another's lock, such as D7.5's
  // order once D7.4 locks, the draft it started.
  const startedByApp =
    opensByJob(toolId) ||
    allTools.find((tool) => tool.id === toolId)?.manyRecords?.runs !==
      undefined ||
    allTools.find((tool) => tool.id === toolId)?.manyRecords?.byApp === true ||
    allTools.find((tool) => tool.id === toolId)?.manyRecords?.startsOnLock ===
      true

  return all.filter(
    (record) =>
      route.indexOf(record.toolId) < at ||
      (record.toolId === toolId && startedByApp)
  )
}

const recordsOf = new Map<string, SeedRecord[]>([
  ...toolProjects.map(
    ({ project, stage }) => [project.name, toolRecords(project, stage)] as const
  ),
  ...testProjects.map(
    ({ project, toolId }) =>
      [project.name, testRecords(project, toolId)] as const
  ),
  [NEEDS_TEAM, [{ ...unlocked(NEEDS_TEAM)[0]!, state: "locked" }]],
  [
    BROKEN_TEAM_PROJECT,
    (() => {
      const all = tier1Records(BROKEN_TEAM_PROJECT)
      const at = all.findIndex((record) => record.toolId === "D1.11")
      const risk = all[at]!

      return [
        ...all.slice(0, at),
        {
          ...risk,
          state: "submitted" as const,
          submittedByHandle: "pm",
          payload: {
            ...risk.payload,
            assessorSignature: {
              signedBy: "handle:pm",
              signedAt: "2026-10-02T10:00:00.000Z",
            },
          },
        },
      ]
    })(),
  ],
  [`${DEV_LOCKED} (Tier 1)`, tier1Records(`${DEV_LOCKED} (Tier 1)`)],
  [ACCEPTED_AS_IS_PROJECT, tier1Records(ACCEPTED_AS_IS_PROJECT)],
  [PAPER_SIGNED_PROJECT, tier1Records(PAPER_SIGNED_PROJECT)],
  [TRIGGER_WAITING_PROJECT, tier1Records(TRIGGER_WAITING_PROJECT)],
  [TRIGGER_APPROVED_PROJECT, tier1Records(TRIGGER_APPROVED_PROJECT)],
  [INVOICE_DRAFTED_PROJECT, tier1Records(INVOICE_DRAFTED_PROJECT)],
  [INVOICE_APPROVED_PROJECT, tier1Records(INVOICE_APPROVED_PROJECT)],
  [INVOICE_SENT_BACK_PROJECT, tier1Records(INVOICE_SENT_BACK_PROJECT)],
  [INVOICE_SENT_PROJECT, tier1Records(INVOICE_SENT_PROJECT)],
  [BANK_WAITING_PROJECT, tier1Records(BANK_WAITING_PROJECT)],
  [BANK_FEE_PROJECT, tier1Records(BANK_FEE_PROJECT)],
  [HALF_PAID_PROJECT, tier1Records(HALF_PAID_PROJECT)],
  [RECEIPT_SENT_PROJECT, tier1Records(RECEIPT_SENT_PROJECT)],
  [ADVANCE_OVERDUE_PROJECT, tier1Records(ADVANCE_OVERDUE_PROJECT)],
  [UNBLOCK_SUBMITTED_PROJECT, tier1Records(UNBLOCK_SUBMITTED_PROJECT)],
  [UNBLOCK_APPROVED_PROJECT, tier1Records(UNBLOCK_APPROVED_PROJECT)],
  [ENGINEER_BOOKED_PROJECT, tier1Records(ENGINEER_BOOKED_PROJECT)],
  [DIAGRAM_SUBMITTED_PROJECT, tier1Records(DIAGRAM_SUBMITTED_PROJECT)],
  [OPERATIONS_SUBMITTED_PROJECT, tier1Records(OPERATIONS_SUBMITTED_PROJECT)],
  [DRAWING_SUBMITTED_PROJECT, tier1Records(DRAWING_SUBMITTED_PROJECT)],
  [FUNCTIONS_SUBMITTED_PROJECT, tier1Records(FUNCTIONS_SUBMITTED_PROJECT)],
  [EVOKED_SUBMITTED_PROJECT, tier1Records(EVOKED_SUBMITTED_PROJECT)],
  [
    FUNCTION_DIAGRAM_SUBMITTED_PROJECT,
    tier1Records(FUNCTION_DIAGRAM_SUBMITTED_PROJECT),
  ],
  [MATRIX_SUBMITTED_PROJECT, tier1Records(MATRIX_SUBMITTED_PROJECT)],
  [
    EVOKED_MATRIX_SUBMITTED_PROJECT,
    tier1Records(EVOKED_MATRIX_SUBMITTED_PROJECT),
  ],
  [
    CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
    tier1Records(CONCEPT_SYNTHESIS_SUBMITTED_PROJECT),
  ],
  [
    EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
    tier1Records(EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT),
  ],
  [BELIEVE_SUBMITTED_PROJECT, tier1Records(BELIEVE_SUBMITTED_PROJECT)],
  [TOPOLOGY_SUBMITTED_PROJECT, tier1Records(TOPOLOGY_SUBMITTED_PROJECT)],
  [TOPOLOGY_SKIPPED_PROJECT, tier1Records(TOPOLOGY_SKIPPED_PROJECT)],
  [ICONIC_SUBMITTED_PROJECT, tier1Records(ICONIC_SUBMITTED_PROJECT)],
  [
    ORGAN_STRUCTURE_SUBMITTED_PROJECT,
    tier1Records(ORGAN_STRUCTURE_SUBMITTED_PROJECT),
  ],
  [
    FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT,
    tier1Records(FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT),
  ],
  [
    CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
    tier1Records(CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT),
  ],
  [
    DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
    tier1Records(DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT),
  ],
  [
    CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT,
    tier1Records(CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT),
  ],
  [
    CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT,
    tier1Records(CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT),
  ],
  [
    PRELIMINARY_LAYOUT_SUBMITTED_PROJECT,
    tier1Records(PRELIMINARY_LAYOUT_SUBMITTED_PROJECT),
  ],
  [
    DEFINITIVE_LAYOUT_SUBMITTED_PROJECT,
    tier1Records(DEFINITIVE_LAYOUT_SUBMITTED_PROJECT),
  ],
  [
    PART_SPECIFICATION_SUBMITTED_PROJECT,
    tier1Records(PART_SPECIFICATION_SUBMITTED_PROJECT),
  ],
  [
    CAD_PART_LIST_SUBMITTED_PROJECT,
    tier1Records(CAD_PART_LIST_SUBMITTED_PROJECT),
  ],
  [
    ASSEMBLY_TREE_SUBMITTED_PROJECT,
    tier1Records(ASSEMBLY_TREE_SUBMITTED_PROJECT),
  ],
  [EDDMS_HUB_SUBMITTED_PROJECT, tier1Records(EDDMS_HUB_SUBMITTED_PROJECT)],
  [
    STANDARD_COMPONENTS_SUBMITTED_PROJECT,
    tier1Records(STANDARD_COMPONENTS_SUBMITTED_PROJECT),
  ],
  [
    MASTER_MODEL_SUBMITTED_PROJECT,
    tier1Records(MASTER_MODEL_SUBMITTED_PROJECT),
  ],
  [
    DRAFTING_EXECUTION_SUBMITTED_PROJECT,
    tier1Records(DRAFTING_EXECUTION_SUBMITTED_PROJECT),
  ],
  [FINAL_QA_SUBMITTED_PROJECT, tier1Records(FINAL_QA_SUBMITTED_PROJECT)],
  [
    RENDER_MANIFEST_SUBMITTED_PROJECT,
    tier1Records(RENDER_MANIFEST_SUBMITTED_PROJECT),
  ],
  [DELIVERY_SENT_PROJECT, tier1Records(DELIVERY_SENT_PROJECT)],
  [PRESENTATION_SENT_PROJECT, tier1Records(PRESENTATION_SENT_PROJECT)],
  [MINUTES_SIGNED_PROJECT, tier1Records(MINUTES_SIGNED_PROJECT)],
  [FEEDBACK_SIGNED_PROJECT, tier1Records(FEEDBACK_SIGNED_PROJECT)],
  [REVISION_LOG_SIGNED_PROJECT, tier1Records(REVISION_LOG_SIGNED_PROJECT)],
  [
    SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
    tier1Records(SCOPE_ASSESSMENT_SUBMITTED_PROJECT),
  ],
  [
    REVISION_TICKETS_SIGNED_PROJECT,
    tier1Records(REVISION_TICKETS_SIGNED_PROJECT),
  ],
  [REVISED_TDP_SIGNED_PROJECT, tier1Records(REVISED_TDP_SIGNED_PROJECT)],
  [REVISION_QA_SENT_BACK_PROJECT, tier1Records(REVISION_QA_SENT_BACK_PROJECT)],
  [REVISION_QA_SUBMITTED_PROJECT, tier1Records(REVISION_QA_SUBMITTED_PROJECT)],
  [ACCEPTANCE_SENT_PROJECT, tier1Records(ACCEPTANCE_SENT_PROJECT)],
  [ACCEPTANCE_REVISIONS_PROJECT, tier1Records(ACCEPTANCE_REVISIONS_PROJECT)],
  [PHASE_CLOSED_PROJECT, tier1Records(PHASE_CLOSED_PROJECT)],
  [BOM_SUBMITTED_PROJECT, tier1Records(BOM_SUBMITTED_PROJECT)],
  [PROCUREMENT_SUBMITTED_PROJECT, tier1Records(PROCUREMENT_SUBMITTED_PROJECT)],
  [RFQS_SIGNED_PROJECT, tier1Records(RFQS_SIGNED_PROJECT)],
  [
    VENDOR_SELECTION_SUBMITTED_PROJECT,
    tier1Records(VENDOR_SELECTION_SUBMITTED_PROJECT),
  ],
  [
    PURCHASE_ORDER_SUBMITTED_PROJECT,
    tier1Records(PURCHASE_ORDER_SUBMITTED_PROJECT),
  ],
  [PURCHASE_ORDER_SIGNED_PROJECT, tier1Records(PURCHASE_ORDER_SIGNED_PROJECT)],
  [INSPECTION_SUBMITTED_PROJECT, tier1Records(INSPECTION_SUBMITTED_PROJECT)],
  [INSPECTION_FOLLOW_UP_PROJECT, tier1Records(INSPECTION_FOLLOW_UP_PROJECT)],
  [LEDGER_SUBMITTED_PROJECT, tier1Records(LEDGER_SUBMITTED_PROJECT)],
  [SHIFT_CHECKED_PROJECT, tier1Records(SHIFT_CHECKED_PROJECT)],
  [BRIEFING_SIGNING_PROJECT, tier1Records(BRIEFING_SIGNING_PROJECT)],
  [WORK_ORDER_SUBMITTED_PROJECT, tier1Records(WORK_ORDER_SUBMITTED_PROJECT)],
  [BATCH_HELD_PROJECT, tier1Records(BATCH_HELD_PROJECT)],
  [TRAVELER_SUBMITTED_PROJECT, tier1Records(TRAVELER_SUBMITTED_PROJECT)],
  [INSPECTIONS_PROJECT, tier1Records(INSPECTIONS_PROJECT)],
  [COMPLETION_READY_PROJECT, tier1Records(COMPLETION_READY_PROJECT)],
  [COMPLETION_SUBMITTED_PROJECT, tier1Records(COMPLETION_SUBMITTED_PROJECT)],
  [QA_PREP_PROJECT, tier1Records(QA_PREP_PROJECT)],
  [QA_LOCKED_PROJECT, tier1Records(QA_LOCKED_PROJECT)],
  [VISUAL_FAILED_PROJECT, tier1Records(VISUAL_FAILED_PROJECT)],
  [VISUAL_PASSED_PROJECT, tier1Records(VISUAL_PASSED_PROJECT)],
  [AUDIT_SUBMITTED_PROJECT, tier1Records(AUDIT_SUBMITTED_PROJECT)],
  [AUDIT_PASSED_PROJECT, tier1Records(AUDIT_PASSED_PROJECT)],
  [LOAD_FAILED_PROJECT, tier1Records(LOAD_FAILED_PROJECT)],
  [NCR_SUBMITTED_PROJECT, tier1Records(NCR_SUBMITTED_PROJECT)],
  [NCR_DECIDED_PROJECT, tier1Records(NCR_DECIDED_PROJECT)],
  [REWORK_SUBMITTED_PROJECT, tier1Records(REWORK_SUBMITTED_PROJECT)],
  [REWORK_TAGGED_PROJECT, tier1Records(REWORK_TAGGED_PROJECT)],
  [REWORK_APPROVED_PROJECT, tier1Records(REWORK_APPROVED_PROJECT)],
  [RELEASE_READY_PROJECT, tier1Records(RELEASE_READY_PROJECT)],
  [RELEASE_OPEN_PROJECT, tier1Records(RELEASE_OPEN_PROJECT)],
  [RELEASE_SUBMITTED_PROJECT, tier1Records(RELEASE_SUBMITTED_PROJECT)],
  [RELEASE_LE_SIGNED_PROJECT, tier1Records(RELEASE_LE_SIGNED_PROJECT)],
  [DELIVERY_SUBMITTED_PROJECT, tier1Records(DELIVERY_SUBMITTED_PROJECT)],
  [DELIVERY_CLEARED_PROJECT, tier1Records(DELIVERY_CLEARED_PROJECT)],
  [AS_BUILT_SUBMITTED_PROJECT, tier1Records(AS_BUILT_SUBMITTED_PROJECT)],
  [AUTHORING_OPEN_PROJECT, tier1Records(AUTHORING_OPEN_PROJECT)],
  [AUTHORING_SUBMITTED_PROJECT, tier1Records(AUTHORING_SUBMITTED_PROJECT)],
  [PACKAGE_OPEN_PROJECT, tier1Records(PACKAGE_OPEN_PROJECT)],
  [PACKAGE_SUBMITTED_PROJECT, tier1Records(PACKAGE_SUBMITTED_PROJECT)],
  [VAULT_OPEN_PROJECT, tier1Records(VAULT_OPEN_PROJECT)],
  [VAULT_SUBMITTED_PROJECT, tier1Records(VAULT_SUBMITTED_PROJECT)],
  [LESSONS_OPEN_PROJECT, tier1Records(LESSONS_OPEN_PROJECT)],
  [LESSONS_SUBMITTED_PROJECT, tier1Records(LESSONS_SUBMITTED_PROJECT)],
  [WAYBILL_OPEN_PROJECT, tier1Records(WAYBILL_OPEN_PROJECT)],
  [WAYBILL_SIGNED_PROJECT, tier1Records(WAYBILL_SIGNED_PROJECT)],
  [TRANSIT_OPEN_PROJECT, tier1Records(TRANSIT_OPEN_PROJECT)],
  [TRANSIT_SUBMITTED_PROJECT, tier1Records(TRANSIT_SUBMITTED_PROJECT)],
  [ACCEPTANCE_OPEN_PROJECT, tier1Records(ACCEPTANCE_OPEN_PROJECT)],
  [ACCEPTANCE_SUBMITTED_PROJECT, tier1Records(ACCEPTANCE_SUBMITTED_PROJECT)],
  [CERTIFICATE_OPEN_PROJECT, tier1Records(CERTIFICATE_OPEN_PROJECT)],
  [CERTIFICATE_CLIENT_PROJECT, tier1Records(CERTIFICATE_CLIENT_PROJECT)],
  [CERTIFICATE_HE_PROJECT, tier1Records(CERTIFICATE_HE_PROJECT)],
  [BILLING_OPEN_PROJECT, tier1Records(BILLING_OPEN_PROJECT)],
  [BILLING_SUBMITTED_PROJECT, tier1Records(BILLING_SUBMITTED_PROJECT)],
  [LATE_DELIVERY_PROJECT, tier1Records(LATE_DELIVERY_PROJECT)],
  [BILLED_PROJECT, tier1Records(BILLED_PROJECT)],
  [TRAINING_OPEN_PROJECT, tier1Records(TRAINING_OPEN_PROJECT)],
  [TRAINING_SUBMITTED_PROJECT, tier1Records(TRAINING_SUBMITTED_PROJECT)],
  [COMPETENCY_PROJECT, tier1Records(COMPETENCY_PROJECT)],
  [SUPPORT_OPEN_PROJECT, tier1Records(SUPPORT_OPEN_PROJECT)],
  [SUPPORT_FINAL_PROJECT, tier1Records(SUPPORT_FINAL_PROJECT)],
  [HANDOVER_OPEN_PROJECT, tier1Records(HANDOVER_OPEN_PROJECT)],
  [HANDOVER_SUBMITTED_PROJECT, tier1Records(HANDOVER_SUBMITTED_PROJECT)],
  [HANDED_OVER_PROJECT, tier1Records(HANDED_OVER_PROJECT)],
  [HANDED_OVER_EARLIER_PROJECT, tier1Records(HANDED_OVER_EARLIER_PROJECT)],
  [OVERDUE_LOGGED_PROJECT, tier1Records(OVERDUE_LOGGED_PROJECT)],
  [OVERDUE_SUBMITTED_PROJECT, tier1Records(OVERDUE_SUBMITTED_PROJECT)],
  [OVERDUE_HALTED_PROJECT, tier1Records(OVERDUE_HALTED_PROJECT)],
  [`${DEV_UNLOCKED} (Tier 1)`, unlocked(`${DEV_UNLOCKED} (Tier 1)`)],
  [`${DEV_LOCKED} (Tier 3)`, tier3Records(`${DEV_LOCKED} (Tier 3)`)],
  [`${DEV_UNLOCKED} (Tier 3)`, unlocked(`${DEV_UNLOCKED} (Tier 3)`)],
])

// Every sample picture, by its file IDs.
const sampleFiles = new Map(
  [
    technicalDiagram,
    functionStructure,
    topologyPicture,
    iconicPicture,
    organStructurePicture,
    ...optionPictures,
    ...evokedOptionPictures,
    ...finalOrganStructureDrawings,
    ...p5a3Drawings,
    ...p5a4Drawings,
    ...p5a5Drawings,
    ...p5b1Drawings,
    ...p5b2Drawings,
    componentPhotos,
    packageFiles,
    driverSignature,
    operatorSignatures,
    renders,
  ]
    .flat()
    .map((file) => [file.id, file])
)

// A file is the project's own, so each project gets its own rows for the
// sample pictures its records hold: a project's ID for each, and a key that
// opens the shared picture (`name--copy.png` opens `name.png`, see
// server/files/storage.ts).
function ownFile(file: SeedFile, project: string): SeedFile {
  const id = idFrom(`${project}:${file.id}`)
  const [name, extension] = file.key.split(/\.(?=[a-z]+$)/)

  return { ...file, id, key: `${name}--${id.slice(0, 8)}.${extension}` }
}

// The project's records with each sample picture pointing at its own copy.
function ownFiles(project: string, records: SeedRecord[]): SeedRecord[] {
  return records.map((record) =>
    JSON.parse(
      JSON.stringify(record).replace(/file:([0-9a-f-]{36})/g, (held, id) => {
        const file = sampleFiles.get(id)

        return file ? `file:${ownFile(file, project).id}` : held
      })
    )
  )
}

export const projectRecords = new Map(
  [...recordsOf].map(([project, records]) => [
    project,
    ownFiles(project, records),
  ])
)

// The sample pictures `records` point at, as `project`'s own files.
function filesOf(project: string, records: SeedRecord[]): SeedFile[] {
  const held = new Set(
    [...JSON.stringify(records).matchAll(/file:([0-9a-f-]{36})/g)].map(
      ([, id]) => id!
    )
  )

  return [...held].flatMap((id) => {
    const file = sampleFiles.get(id)

    return file ? [ownFile(file, project)] : []
  })
}

// The files each project's seeded records hold, put on the project before
// its records, as an upload would be: exactly the sample pictures they
// point at, so no picture is ever missing.
export const projectFiles = new Map(
  [...recordsOf].map(([project, records]) => [
    project,
    filesOf(project, records),
  ])
)

// The records and files the seed gives `like`, made for another project,
// such as a walkthrough project copied from a test project: its pictures
// are its own files.
export function seedFor(project: string, like: string) {
  const records = recordsOf.get(like) ?? []

  return {
    records: ownFiles(project, records),
    files: filesOf(project, records),
  }
}

// Requests to unlock a locked record, waiting for the project's PM: on the
// approved project, a change to the client's web form.
export const projectChangeRequests = new Map<string, SeedChangeRequest[]>([
  [
    toolProjectName("Tier_1", "locked"),
    [
      {
        toolId: "D1.1",
        day: 4,
        reason:
          "The client emailed a photo of the equipment nameplate. It belongs with the attached files.",
      },
    ],
  ],
])

export const projectComments = new Map<string, SeedComment[]>([
  [
    `${DEV_LOCKED} (Tier 1)`,
    [
      {
        toolId: "D1.2",
        role: "PM",
        hour: 3,
        body: "The second photo looks like a different site from the address on the form. Did the client confirm it?",
        replies: [
          {
            role: "OM",
            hour: 5,
            body: "Yes. I called them: it is the old boiler house behind the main plant, same address.",
          },
        ],
      },
      {
        toolId: "D1.2",
        role: "OM",
        hour: 1,
        body: "The client's email has a typo. I used the one from their website.",
        resolved: true,
        replies: [
          {
            role: "PM",
            hour: 2,
            body: "Good. Put the right one in D1.3 as well.",
          },
        ],
      },
    ],
  ],
])
