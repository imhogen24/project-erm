import {
  roles,
  type ProjectStatus,
  type Role,
  type ServiceTrack,
} from "@/db/schema"
import { accessRow, writingRoles } from "@imhogen/engine/permissions"
import { allTools } from "@/workbooks"
import {
  DEV_LOCKED,
  DEV_PROJECT,
  DEV_UNLOCKED,
} from "@/server/workflow/dev-unlocked"

export type Client = {
  name: string
  email: string
  organisation: string
  phone: string
}

type Tier1Request = {
  scope: string[]
  title: string
  objective: string
  materialInputs: string
  energyInputs: string
  transformation: string
  outputs: string
  byProducts?: string
  budget?: string
  timeline?: string
}

type Tier3Request = {
  inputMaterialType: string
  assetCondition: string
  services: string[]
  endGoal: string
  standard: string
  outputFormats: string[]
}

// Who is on the project: one person for every role, so any role can be logged
// in as on it, or nobody yet.
export type Team = "everyone" | "nobody"

export type SeedProject = {
  name: string
  serviceTrack: ServiceTrack
  status: ProjectStatus
  // When the website received the request. The request ID is made from it, the
  // way the website makes it, so the ID is the same every time this runs.
  received: string
  site: string
  client: Client
  team: Team
  // Extra project roles written directly by the seed, e.g. a live-style
  // project that already breaks the team rule.
  extraRoles?: readonly { handle: string; role: Role }[]
  request: Tier1Request | Tier3Request
}

export function isTier3(
  request: SeedProject["request"]
): request is Tier3Request {
  return "services" in request
}

export function requestIdOf(project: SeedProject) {
  const prefix = project.serviceTrack === "Tier_1" ? "T1" : "T3"

  return `${prefix}-${Date.parse(project.received)}`
}

// The Dev projects' requests (stageProjects below).
function tier1Stage(
  name: string,
  status: ProjectStatus,
  received: string,
  site: string,
  client: Client,
  team: Team,
  title: string,
  objective: string
): SeedProject {
  return {
    name,
    serviceTrack: "Tier_1",
    status,
    received,
    site,
    client,
    team,
    request: {
      scope: ["Product Design", "Process / Factory Design"],
      title,
      objective,
      materialInputs: "Raw produce in sacks, clean water",
      energyInputs: "415 V supply, LPG for heating",
      transformation: "Wash, process and dry in one line",
      outputs: "A commissioned line with drawings and an O&M manual",
      byProducts: "Waste water and husks",
      budget: "GHS 250,000",
      timeline: "10 weeks",
    },
  }
}

function tier3Stage(
  name: string,
  status: ProjectStatus,
  received: string,
  site: string,
  client: Client,
  team: Team,
  endGoal: string
): SeedProject {
  return {
    name,
    serviceTrack: "Tier_3",
    status,
    received,
    site,
    client,
    team,
    request: {
      inputMaterialType: "Physical Part / Machine",
      assetCondition: "In service, no drawings exist",
      services: [
        "3D Solid Modeling (STEP/IGES)",
        "2D Manufacturing Drawings (GD&T)",
      ],
      endGoal,
      standard: "ISO",
      outputFormats: ["PDF", "STEP"],
    },
  }
}

// The one client on every project, so one account tests the client's side.
export const client: Client = {
  name: "Akosua Mensah",
  email: "client@client.test",
  organisation: "Client Test Ltd",
  phone: "0244 000 001",
}

// The tool being built, on each tier. Each time a tool is built these move on
// to it, and the projects below move with them. A tier the tool does not
// serve names the tool that takes its place there.
export const CURRENT_TOOL = "D1.16"

const CURRENT_TIER_3_TOOL = "D1.16"

export function currentToolFor(track: ServiceTrack) {
  return track === "Tier_1" ? CURRENT_TOOL : CURRENT_TIER_3_TOOL
}

const CURRENT_TIERS: readonly ServiceTrack[] = ["Tier_1", "Tier_3"]

// Who writes a tool and who approves it, from the matrix: the OM and the PM
// where the matrix names no one else. A tool only the client writes, such
// as D6.4, is the client's; the client's own D1.1 web request stays the
// OM's to receive. A tool that locks on submit has no approver: its writer
// locks it.
export function writerOf(toolId: string): Role {
  const writers = writingRoles(toolId)

  if (toolId !== "D1.1" && writers.length === 1 && writers[0] === "Client") {
    return "Client"
  }

  return writers.find((role) => role !== "Client") ?? "OM"
}

export function approverOf(toolId: string): Role {
  const row = accessRow(toolId) ?? {}

  const tool = allTools.find((each) => each.id === toolId)

  if (tool?.locksOnSubmit) {
    return writerOf(toolId)
  }

  // A review answered by an earlier signer, such as D8.6's QA Officer, is
  // theirs first.
  const turns = tool?.signInTurn

  const reviewer =
    turns && "reviewedBy" in turns && turns.reviewedBy
      ? tool.fields.find((field) => field.key === turns.reviewedBy)
      : undefined

  if (reviewer && "signedBy" in reviewer && reviewer.signedBy?.[0]) {
    return reviewer.signedBy[0]
  }

  // A tool that names its approvers, such as D6.5.4's HE, is approved by
  // them, though the matrix gives other roles RA too.
  return (
    tool?.approvers?.[0] ?? roles.find((role) => row[role] === "RA") ?? "PM"
  )
}

// Where the tool being built stands on a project: open and empty for its
// writer, submitted and waiting for its approver, or approved and locked.
export type ToolStage = "open" | "submitted" | "locked"

export const toolStages: readonly ToolStage[] = ["open", "submitted", "locked"]

function stageLabel(stage: ToolStage, tool: string) {
  switch (stage) {
    case "open": {
      return `1 Fill in (${writerOf(tool)})`
    }

    case "submitted": {
      return `2 Approve (${approverOf(tool)})`
    }

    case "locked": {
      return "3 Approved"
    }
  }
}

function tierLabel(track: ServiceTrack) {
  return track === "Tier_1" ? "Tier 1" : "Tier 3"
}

export function toolProjectName(track: ServiceTrack, stage: ToolStage) {
  const tool = currentToolFor(track)

  return `${DEV_PROJECT}${tool} ${tierLabel(track)} · ${stageLabel(stage, tool)}`
}

// Every project has everyone on it, one person per role, so logging in as any
// role shows the same projects from that role's side.
export const toolProjects: readonly {
  project: SeedProject
  stage: ToolStage
}[] = CURRENT_TIERS.flatMap((track, tierIndex) =>
  toolStages.map((stage, stageIndex) => {
    const received = new Date(
      Date.UTC(2026, 9, 1 + tierIndex * 3 + stageIndex, 9)
    ).toISOString()

    const name = toolProjectName(track, stage)

    return {
      stage,
      project:
        track === "Tier_1"
          ? tier1Stage(
              name,
              "active",
              received,
              "Accra",
              client,
              "everyone",
              "Small rice mill with destoner",
              "Mill 1 tonne of paddy an hour with a destoner and polisher."
            )
          : tier3Stage(
              name,
              "active",
              received,
              "Accra",
              client,
              "everyone",
              "Drawings of the aggregate hopper and its chute, measured on site"
            ),
    }
  })
)

// The tools a track runs, in the order they open: the registry's order, less
// the tools of the other tier.
export function routeOf(track: ServiceTrack): string[] {
  const tier = track === "Tier_1" ? 1 : 3

  return allTools
    .filter((tool) => tool.tier === "both" || tool.tier === tier)
    .map((tool) => tool.id)
}

export const TEST_PROJECT = `${DEV_PROJECT}Test `

export function testProjectName(track: ServiceTrack, toolId: string) {
  const tool = allTools.find((each) => each.id === toolId)

  return `${TEST_PROJECT}${toolId} ${tool?.name ?? ""} (${tierLabel(track)})`
}

// One project for each tool on each tier, to test that tool: every tool
// before it is locked with sample answers, and the tool itself is open and
// empty, starting from those answers as a real project would. The client's
// web form, D1.1, is the first record of every project, so it has none.
// A newly built tool gets its project once it is registered.
export const testProjects: readonly {
  project: SeedProject
  toolId: string
}[] = CURRENT_TIERS.flatMap((track, tierIndex) =>
  routeOf(track)
    .slice(1)
    .map((toolId, index) => {
      // The first 71 tools fit before the fixed September stage projects.
      // The next ten start a month on, before the one on 20 October, and
      // the rest from 20 December, after every fixed project, so their
      // request IDs do not collide.

      const day =
        index >= 81 ? 173 + (index - 81) : 1 + index + (index >= 71 ? 30 : 0)

      const received = new Date(
        Date.UTC(2026, 6, day, 9 + tierIndex)
      ).toISOString()

      const name = testProjectName(track, toolId)

      return {
        toolId,
        project:
          track === "Tier_1"
            ? tier1Stage(
                name,
                "active",
                received,
                "Accra",
                client,
                "everyone",
                "Small rice mill with destoner",
                "Mill 1 tonne of paddy an hour with a destoner and polisher."
              )
            : tier3Stage(
                name,
                "active",
                received,
                "Accra",
                client,
                "everyone",
                "Drawings of the aggregate hopper and its chute, measured on site"
              ),
      }
    })
)

// A request no one has been assigned to yet, for the IT/Admin to staff.
export const NEEDS_TEAM = `${DEV_PROJECT}New request · Assign a team (IT/Admin)`

const needsTeam = tier1Stage(
  NEEDS_TEAM,
  "active",
  "2026-10-20T09:00:00Z",
  "Kumasi",
  client,
  "nobody",
  "Cocoa roasting and cooling line",
  "Roast 1.5 tonnes of cocoa beans an hour and cool them."
)

// A project that already breaks the team rule: Ama Owusu is PM and LE, Kojo
// Antwi is a second LE, and D1.11 was submitted by Ama Owusu.
export const BROKEN_TEAM_PROJECT = `${DEV_PROJECT}Cassava drying line · Team conflict`

const brokenTeam: SeedProject = {
  ...tier1Stage(
    BROKEN_TEAM_PROJECT,
    "active",
    "2026-10-21T09:00:00Z",
    "Takoradi",
    client,
    "everyone",
    "Cassava grating and flash drying line",
    "Grate and flash-dry 2 tonnes of cassava root an hour."
  ),
  extraRoles: [{ handle: "pm", role: "LE" }],
}

// For testing every tool built: one project per tier with every tool built
// locked, and one with every tool open at once
// (server/workflow/dev-unlocked.ts).
export const stageProjects: readonly SeedProject[] = [
  tier1Stage(
    `${DEV_LOCKED} (Tier 1)`,
    "active",
    "2026-09-10T09:00:00Z",
    "Accra",
    client,
    "everyone",
    "Small rice mill with destoner",
    "Mill 1 tonne of paddy an hour with a destoner and polisher."
  ),
  tier1Stage(
    `${DEV_UNLOCKED} (Tier 1)`,
    "active",
    "2026-09-11T09:00:00Z",
    "Accra",
    client,
    "everyone",
    "Palm fruit press and clarifier",
    "Press 1 tonne of palm fruit an hour and clarify the oil."
  ),
  tier3Stage(
    `${DEV_LOCKED} (Tier 3)`,
    "active",
    "2026-09-12T09:00:00Z",
    "Accra",
    client,
    "everyone",
    "Drawings of the aggregate hopper and its chute, measured on site"
  ),
  tier3Stage(
    `${DEV_UNLOCKED} (Tier 3)`,
    "active",
    "2026-09-13T09:00:00Z",
    "Accra",
    client,
    "everyone",
    "Manufacturing drawings of a worn crusher gearbox so it can be made locally"
  ),
]

// A Tier 1 project whose client accepted the draft contract as it is in
// D2.7, so D2.8, the negotiation meeting invite, never opens.
export const ACCEPTED_AS_IS_PROJECT = `${DEV_PROJECT}D2.7 Accepted as-is (Tier 1)`

const acceptedAsIs = tier1Stage(
  ACCEPTED_AS_IS_PROJECT,
  "active",
  "2026-09-14T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose final contract was signed on paper (D2.11 sent by
// Physical Courier), so D2.12 starts on Physical Scan with no files.
export const PAPER_SIGNED_PROJECT = `${DEV_PROJECT}D2.11 Signed on Paper (Tier 1)`

const paperSigned = tier1Stage(
  PAPER_SIGNED_PROJECT,
  "active",
  "2026-09-15T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Cassava grater with press",
  "Grate and press 500 kg of cassava an hour for gari."
)

// Two Tier 1 projects in Workbook 3's first payment milestone cycle: on the
// first the PM's D3.3 for 2.2 waits for the FO; on the second the FO
// approved it, so a new D3.3 is open for 2.3.
export const TRIGGER_WAITING_PROJECT = `${DEV_PROJECT}D3.3 Waiting for the FO (Tier 1)`

export const TRIGGER_APPROVED_PROJECT = `${DEV_PROJECT}D3.3 2.2 Approved (Tier 1)`

const triggerWaiting = tier1Stage(
  TRIGGER_WAITING_PROJECT,
  "active",
  "2026-09-16T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project two cycles in: the FO drafted and locked the invoice for
// 2.2 (D3.4) and approved the trigger for 2.3, so D3.4 for 2.3 is open.
export const INVOICE_DRAFTED_PROJECT = `${DEV_PROJECT}D3.4 2.2 Invoiced (Tier 1)`

const invoiceDrafted = tier1Stage(
  INVOICE_DRAFTED_PROJECT,
  "active",
  "2026-09-18T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose 2.2 invoice the PM approved as Head of Finance, so
// D3.5 for 2.2 is locked and the approved invoice PDF can be read.
export const INVOICE_APPROVED_PROJECT = `${DEV_PROJECT}D3.5 2.2 Approved (Tier 1)`

const invoiceApproved = tier1Stage(
  INVOICE_APPROVED_PROJECT,
  "active",
  "2026-09-19T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose approved 2.2 invoice the FO sent to the client, so
// D3.6 for 2.2 is locked with the payment clock started.
export const INVOICE_SENT_PROJECT = `${DEV_PROJECT}D3.6 2.2 Sent (Tier 1)`

const invoiceSent = tier1Stage(
  INVOICE_SENT_PROJECT,
  "active",
  "2026-09-21T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose 2.2 invoice the FO sent, and whose bank the FO
// checked twice since with no payment, so D3.7 for 2.2 holds two earlier
// checks (Continue waiting) and the third is open.
export const BANK_WAITING_PROJECT = `${DEV_PROJECT}D3.7 2.2 Waiting (Tier 1)`

const bankWaiting = tier1Stage(
  BANK_WAITING_PROJECT,
  "active",
  "2026-09-22T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// Tier 1 projects whose 2.2 payment the FO logged at D3.7 and proceeded,
// so D3.8 for 2.2 is open for the FO: on the first, the deposit is 15.00
// short of the invoice (bank fees); on the second, only half came in.
export const BANK_FEE_PROJECT = `${DEV_PROJECT}D3.8 2.2 Bank Fees (Tier 1)`

export const HALF_PAID_PROJECT = `${DEV_PROJECT}D3.8 2.2 Half Paid (Tier 1)`

const [bankFee, halfPaid] = [
  [BANK_FEE_PROJECT, "2026-09-23T09:00:00Z"],
  [HALF_PAID_PROJECT, "2026-09-24T09:00:00Z"],
].map(([name, received]) =>
  tier1Stage(
    name!,
    "active",
    received!,
    "Accra",
    client,
    "everyone",
    "Small rice mill with destoner",
    "Mill 1 tonne of paddy an hour with a destoner and polisher."
  )
)

// A Tier 1 project whose 2.2 invoice the PM failed at D3.5 and sent back, so
// D3.5 is locked with the failed check and D3.4 is a draft for the FO again.
export const INVOICE_SENT_BACK_PROJECT = `${DEV_PROJECT}D3.5 2.2 Sent Back (Tier 1)`

const invoiceSentBack = tier1Stage(
  INVOICE_SENT_BACK_PROJECT,
  "active",
  "2026-09-20T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose 2.2 payment the PM approved at D3.8 and whose
// receipt the FO sent at D3.9, so D3.9 for 2.2 is locked as IMHO-REC26-001.
export const RECEIPT_SENT_PROJECT = `${DEV_PROJECT}D3.9 2.2 Sent (Tier 1)`

const receiptSent = tier1Stage(
  RECEIPT_SENT_PROJECT,
  "active",
  "2026-09-25T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose advance invoice went out on 20 Oct 2026 and has not
// cleared, so D3.2 shows row 2.1 overdue.
export const ADVANCE_OVERDUE_PROJECT = `${DEV_PROJECT}D3.2 Advance Overdue (Tier 1)`

const advanceOverdue = tier1Stage(
  ADVANCE_OVERDUE_PROJECT,
  "active",
  "2026-09-28T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// Tier 1 projects past 2.2's receipt: on the first the FO submitted D3.10
// for 2.2, waiting for the PM's signature; on the second the PM signed it,
// which approved and locked it.
export const UNBLOCK_SUBMITTED_PROJECT = `${DEV_PROJECT}D3.10 2.2 Submitted (Tier 1)`

export const UNBLOCK_APPROVED_PROJECT = `${DEV_PROJECT}D3.10 2.2 Approved (Tier 1)`

const [unblockSubmitted, unblockApproved] = [
  UNBLOCK_SUBMITTED_PROJECT,
  UNBLOCK_APPROVED_PROJECT,
].map((name, index) =>
  tier1Stage(
    name,
    "active",
    `2026-09-2${6 + index}T09:00:00Z`,
    "Accra",
    client,
    "everyone",
    "Small rice mill with destoner",
    "Mill 1 tonne of paddy an hour with a destoner and polisher."
  )
)

// Tier 1 projects whose 2.2 invoice fell due 14 days before the seed ran,
// unpaid, so the app opened D3.11 for 2.2: on the first the FO has logged
// the first follow-ups; on the second the FO submitted it, waiting for the
// PM's signature; on the third the PM signed it with the halt answered Yes,
// so engineering work is halted.
export const OVERDUE_LOGGED_PROJECT = `${DEV_PROJECT}D3.11 2.2 Overdue (Tier 1)`

export const OVERDUE_SUBMITTED_PROJECT = `${DEV_PROJECT}D3.11 2.2 Submitted (Tier 1)`

export const OVERDUE_HALTED_PROJECT = `${DEV_PROJECT}D3.11 2.2 Work Halted (Tier 1)`

const [overdueLogged, overdueSubmitted, overdueHalted] = [
  OVERDUE_LOGGED_PROJECT,
  OVERDUE_SUBMITTED_PROJECT,
  OVERDUE_HALTED_PROJECT,
].map((name, index) =>
  tier1Stage(
    name,
    "active",
    `2026-11-0${1 + index}T09:00:00Z`,
    "Accra",
    client,
    "everyone",
    "Small rice mill with destoner",
    "Mill 1 tonne of paddy an hour with a destoner and polisher."
  )
)

// A Tier 1 project whose resource request (D4.2) and team assignment (D4.3)
// the HE signed and locked, rostering the AE for 15 days, so another
// project's D4.2 shows those days as the AE's Current Utilization Status.
export const ENGINEER_BOOKED_PROJECT = `${DEV_PROJECT}D4.2 Approved (Tier 1)`

const engineerBooked = tier1Stage(
  ENGINEER_BOOKED_PROJECT,
  "active",
  "2026-11-10T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P3a.1 the LE submitted with the executed
// project sample's meat slicer, so its diagram can be seen and the HE can
// review it.
export const DIAGRAM_SUBMITTED_PROJECT = `${DEV_PROJECT}P3a.1 Submitted (Tier 1)`

const diagramSubmitted = tier1Stage(
  DIAGRAM_SUBMITTED_PROJECT,
  "active",
  "2026-11-11T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P3a.2 the LE submitted with the executed
// project sample's seven operation stages, so its flow can be seen and the
// HE can review it.
export const OPERATIONS_SUBMITTED_PROJECT = `${DEV_PROJECT}P3a.2 Submitted (Tier 1)`

const operationsSubmitted = tier1Stage(
  OPERATIONS_SUBMITTED_PROJECT,
  "active",
  "2026-11-12T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P3a.3 the LE submitted with a drawing of the
// executed project sample's meat slicer process, so the HE can review it.
export const DRAWING_SUBMITTED_PROJECT = `${DEV_PROJECT}P3a.3 Submitted (Tier 1)`

const drawingSubmitted = tier1Stage(
  DRAWING_SUBMITTED_PROJECT,
  "active",
  "2026-11-13T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P3b.1 the LE submitted with the executed project
// sample's fourteen meat slicer functions, so the HE can review it.
export const FUNCTIONS_SUBMITTED_PROJECT = `${DEV_PROJECT}P3b.1 Submitted (Tier 1)`

const functionsSubmitted = tier1Stage(
  FUNCTIONS_SUBMITTED_PROJECT,
  "active",
  "2026-11-14T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P3b.2 the LE submitted with the executed project
// sample's evoked function, "Hold Meat", so the HE can review it.
export const EVOKED_SUBMITTED_PROJECT = `${DEV_PROJECT}P3b.2 Submitted (Tier 1)`

const evokedSubmitted = tier1Stage(
  EVOKED_SUBMITTED_PROJECT,
  "active",
  "2026-11-15T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P3b.3 the LE submitted with a sample drawing, so
// the HE can review it.
export const FUNCTION_DIAGRAM_SUBMITTED_PROJECT = `${DEV_PROJECT}P3b.3 Submitted (Tier 1)`

const functionDiagramSubmitted = tier1Stage(
  FUNCTION_DIAGRAM_SUBMITTED_PROJECT,
  "active",
  "2026-11-16T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P4.1a the AE submitted with the sample's options,
// five with pictures for FID 2, so the HE can review it.
export const MATRIX_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.1a Submitted (Tier 1)`

const matrixSubmitted = tier1Stage(
  MATRIX_SUBMITTED_PROJECT,
  "active",
  "2026-11-17T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P4.1b the AE submitted with the sample's options,
// three with pictures for EFID 1, so the HE can review it.
export const EVOKED_MATRIX_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.1b Submitted (Tier 1)`

const evokedMatrixSubmitted = tier1Stage(
  EVOKED_MATRIX_SUBMITTED_PROJECT,
  "active",
  "2026-11-18T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P4.2a the AE submitted with Concepts A-C for the
// main functions, so the HE can review it.
export const CONCEPT_SYNTHESIS_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.2a Submitted (Tier 1)`

const conceptSynthesisSubmitted = tier1Stage(
  CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
  "active",
  "2026-11-19T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

// A Tier 1 project whose P4.2b the AE submitted, completing the locked
// P4.2a's Concepts A-C with the evoked function, so the HE can review it.
export const EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.2b Submitted (Tier 1)`

const evokedConceptSynthesisSubmitted = tier1Stage(
  EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
  "active",
  "2026-11-20T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P4.3 the AE submitted, scoring P4.2a's Concepts
// A-C with the sample's Knowledge and Confidence and selecting Concept A,
// so the HE can review it.
export const BELIEVE_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.3 Submitted (Tier 1)`

const believeSubmitted = tier1Stage(
  BELIEVE_SUBMITTED_PROJECT,
  "active",
  "2026-11-21T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// Two Tier 1 projects whose P4.4a the AE submitted, after P4.3 locked with
// Concept A Selected, so the HE can review it: one with the topology drawn
// on the canvas, one marked Not required with a reason.
export const TOPOLOGY_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.4a Submitted (Tier 1)`

export const TOPOLOGY_SKIPPED_PROJECT = `${DEV_PROJECT}P4.4a Not Required (Tier 1)`

const topologySubmitted = tier1Stage(
  TOPOLOGY_SUBMITTED_PROJECT,
  "active",
  "2026-11-24T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P4.4b the AE submitted, the topology redrawn as
// icons with the sample's key, after P4.4a locked, so the HE can review it.
export const ICONIC_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.4b Submitted (Tier 1)`

const iconicSubmitted = tier1Stage(
  ICONIC_SUBMITTED_PROJECT,
  "active",
  "2026-11-26T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const topologySkipped = tier1Stage(
  TOPOLOGY_SKIPPED_PROJECT,
  "active",
  "2026-11-25T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P4.5a the AE submitted, after P4.4b locked: the HE
// can review the organ structure (three organs and a canvas).
export const ORGAN_STRUCTURE_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.5a Submitted (Tier 1)`

const organStructureSubmitted = tier1Stage(
  ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  "active",
  "2026-11-27T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P4.5b the LE submitted, after P4.5a locked: the HE
// can review the final organ structure of each synthesis.
export const FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT = `${DEV_PROJECT}P4.5b Submitted (Tier 1)`

const finalOrganStructureSubmitted = tier1Stage(
  FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  "active",
  "2026-11-28T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P5a.1 the LE submitted, after P4.5b locked: the HE
// can review the constructional requirements.
export const CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT = `${DEV_PROJECT}P5a.1 Submitted (Tier 1)`

const constructionalRequirementsSubmitted = tier1Stage(
  CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  "active",
  "2026-11-29T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P5a.2 the LE submitted, after P5a.1 locked: the HE
// can review the detailed constructional requirements.
export const DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT = `${DEV_PROJECT}P5a.2 Submitted (Tier 1)`

const detailedConstructionalRequirementsSubmitted = tier1Stage(
  DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  "active",
  "2026-11-30T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P5a.3 the AE submitted, after P5a.2 locked: the HE
// can review the constructional concepts and their mathematical models.
export const CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT = `${DEV_PROJECT}P5a.3 Submitted (Tier 1)`

const constructionalConceptSubmitted = tier1Stage(
  CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT,
  "active",
  "2026-12-01T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P5a.4 the AE submitted, after P5a.3 locked: the HE
// can review the elaborated constructional structure.
export const CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT = `${DEV_PROJECT}P5a.4 Submitted (Tier 1)`

const constructionalStructureSubmitted = tier1Stage(
  CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT,
  "active",
  "2026-12-02T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P5a.5 the AE submitted, after P5a.4 locked: the HE
// can review the preliminary constructional layouts.
export const PRELIMINARY_LAYOUT_SUBMITTED_PROJECT = `${DEV_PROJECT}P5a.5 Submitted (Tier 1)`

const preliminaryLayoutSubmitted = tier1Stage(
  PRELIMINARY_LAYOUT_SUBMITTED_PROJECT,
  "completed",
  "2026-12-03T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P5b.1 the AE submitted, after P5a.5 locked: the HE
// can review the definitive constructional layouts.
export const DEFINITIVE_LAYOUT_SUBMITTED_PROJECT = `${DEV_PROJECT}P5b.1 Submitted (Tier 1)`

const definitiveLayoutSubmitted = tier1Stage(
  DEFINITIVE_LAYOUT_SUBMITTED_PROJECT,
  "completed",
  "2026-12-04T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P5b.2 the AE submitted, after P5b.1 locked: the HE
// can review the part definitive specifications.
export const PART_SPECIFICATION_SUBMITTED_PROJECT = `${DEV_PROJECT}P5b.2 Submitted (Tier 1)`

const partSpecificationSubmitted = tier1Stage(
  PART_SPECIFICATION_SUBMITTED_PROJECT,
  "completed",
  "2026-12-05T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P6.1 the AE submitted, after P5b.2 locked: the HE
// can review the CAD part list and master BOM.
export const CAD_PART_LIST_SUBMITTED_PROJECT = `${DEV_PROJECT}P6.1 Submitted (Tier 1)`

const cadPartListSubmitted = tier1Stage(
  CAD_PART_LIST_SUBMITTED_PROJECT,
  "completed",
  "2026-12-06T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose P6.2 the AE submitted, after P6.1 locked: the HE
// can review the assembly hierarchy tree.
export const ASSEMBLY_TREE_SUBMITTED_PROJECT = `${DEV_PROJECT}P6.2 Submitted (Tier 1)`

const assemblyTreeSubmitted = tier1Stage(
  ASSEMBLY_TREE_SUBMITTED_PROJECT,
  "completed",
  "2026-12-07T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose D6.5.1 the PM submitted, after P6.2 locked, which
// locks it: the LE, AE, LD and CR can read the project hub and its file
// names.
export const EDDMS_HUB_SUBMITTED_PROJECT = `${DEV_PROJECT}D6.5.1 Submitted (Tier 1)`

const eddmsHubSubmitted = tier1Stage(
  EDDMS_HUB_SUBMITTED_PROJECT,
  "completed",
  "2026-12-08T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose D6.5.2a the LE submitted, after D6.5.1 locked,
// which locks it: four standard components, each with its picture.
export const STANDARD_COMPONENTS_SUBMITTED_PROJECT = `${DEV_PROJECT}D6.5.2a Submitted (Tier 1)`

const standardComponentsSubmitted = tier1Stage(
  STANDARD_COMPONENTS_SUBMITTED_PROJECT,
  "completed",
  "2026-12-09T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose D6.5.2 the LE submitted, after D6.5.2a locked,
// which locks it: the meat slicer's sub-assemblies and parts from P6.2,
// each with its part number and material.
export const MASTER_MODEL_SUBMITTED_PROJECT = `${DEV_PROJECT}D6.5.2 Submitted (Tier 1)`

const masterModelSubmitted = tier1Stage(
  MASTER_MODEL_SUBMITTED_PROJECT,
  "completed",
  "2026-12-10T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose D6.5.3 the AE submitted once every component was
// Ready for QA, which locks it: D6.5.2's five items, each drafted and
// checked.
export const DRAFTING_EXECUTION_SUBMITTED_PROJECT = `${DEV_PROJECT}D6.5.3 Submitted (Tier 1)`

const draftingExecutionSubmitted = tier1Stage(
  DRAFTING_EXECUTION_SUBMITTED_PROJECT,
  "completed",
  "2026-12-11T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose D6.5.4 the LD submitted once every issue was
// Closed, waiting for the HE to approve it: active, so Approve shows.
export const FINAL_QA_SUBMITTED_PROJECT = `${DEV_PROJECT}D6.5.4 Submitted (Tier 1)`

// A Tier 1 project whose RND.D1.3 the AE submitted with every render
// uploaded and its BIP source verified, waiting for the LE to approve it:
// active, so Approve shows.
export const RENDER_MANIFEST_SUBMITTED_PROJECT = `${DEV_PROJECT}RND.D1.3 Submitted (Tier 1)`

// A Tier 1 project whose D6.1 the PM sent, which locked it, and whose client
// has opened the package: active, so its review round can go on.
export const DELIVERY_SENT_PROJECT = `${DEV_PROJECT}D6.1 Sent (Tier 1)`

// A Tier 1 project whose D6.2 the PM sent to the client and submitted once
// the client accepted, which locked it: active, so its round can go on.
export const PRESENTATION_SENT_PROJECT = `${DEV_PROJECT}D6.2 Sent (Tier 1)`

// A Tier 1 project whose D6.3 the PM signed and submitted after the
// presentation, which locked it: active, so its round can go on.
export const MINUTES_SIGNED_PROJECT = `${DEV_PROJECT}D6.3 Signed (Tier 1)`

// A Tier 1 project whose client signed and submitted D6.4 with two
// revision requests, which locked it: active, so its round can go on.
export const FEEDBACK_SIGNED_PROJECT = `${DEV_PROJECT}D6.4 Signed (Tier 1)`

// A Tier 1 project whose PM signed and submitted D6.5 with the sheet's
// three sample revisions, which locked it: active, so its round can go on.
export const REVISION_LOG_SIGNED_PROJECT = `${DEV_PROJECT}D6.5 Signed (Tier 1)`

// A Tier 1 project whose PM submitted D6.6 with the sheet's three sample
// changes, waiting for the LE to sign it: active, so Sign shows.
export const SCOPE_ASSESSMENT_SUBMITTED_PROJECT = `${DEV_PROJECT}D6.6 Submitted (Tier 1)`

const scopeAssessmentSubmitted = tier1Stage(
  SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
  "active",
  "2026-12-18T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose PM signed D6.7 once the LD marked both tickets
// Done, which locked it: D6.6 locked with the sheet's three changes.
export const REVISION_TICKETS_SIGNED_PROJECT = `${DEV_PROJECT}D6.7 Signed (Tier 1)`

const revisionTicketsSigned = tier1Stage(
  REVISION_TICKETS_SIGNED_PROJECT,
  "active",
  "2026-12-18T10:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose AE signed D6.8 with the four files of v2.0, which
// locked it: D6.7 locked with both tickets Done.
export const REVISED_TDP_SIGNED_PROJECT = `${DEV_PROJECT}D6.8 Signed (Tier 1)`

const revisedTdpSigned = tier1Stage(
  REVISED_TDP_SIGNED_PROJECT,
  "active",
  "2026-12-19T10:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose LD submitted D6.9 with a check Fail, which locked
// it and sent D6.8 back to the AE as a draft.
export const REVISION_QA_SENT_BACK_PROJECT = `${DEV_PROJECT}D6.9 Sent Back (Tier 1)`

const revisionQaSentBack = tier1Stage(
  REVISION_QA_SENT_BACK_PROJECT,
  "active",
  "2026-12-19T11:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose LD submitted D6.9 with every check Pass and Yes:
// it waits for the HE's signature.
export const REVISION_QA_SUBMITTED_PROJECT = `${DEV_PROJECT}D6.9 Submitted (Tier 1)`

const revisionQaSubmitted = tier1Stage(
  REVISION_QA_SUBMITTED_PROJECT,
  "active",
  "2026-12-19T12:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose HE sent D6.10 to the client: it waits for the
// client to accept and sign, or to ask for further revisions.
export const ACCEPTANCE_SENT_PROJECT = `${DEV_PROJECT}D6.10 Sent (Tier 1)`

const acceptanceSent = tier1Stage(
  ACCEPTANCE_SENT_PROJECT,
  "active",
  "2026-12-19T13:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose client asked for further revisions on round 1's
// D6.10, which locked it: round 2's D6.1 is open for the PM.
export const ACCEPTANCE_REVISIONS_PROJECT = `${DEV_PROJECT}D6.10 Round 2 (Tier 1)`

// A Tier 1 project whose client accepted round 1's D6.10 and whose PM
// signed D6.11, which locked it and closed Workbook 6.
export const PHASE_CLOSED_PROJECT = `${DEV_PROJECT}D6.11 Signed (Tier 1)`

const phaseClosed = tier1Stage(
  PHASE_CLOSED_PROJECT,
  "active",
  "2026-12-19T15:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose PO submitted D7.2, the buying plan, after D7.1
// locked: its categories run GHS 3,600 over the budget, and it waits for the
// FO's overrun reason and signature.
export const PROCUREMENT_SUBMITTED_PROJECT = `${DEV_PROJECT}D7.2 Submitted (Tier 1)`

const procurementSubmitted = tier1Stage(
  PROCUREMENT_SUBMITTED_PROJECT,
  "active",
  "2026-12-20T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose PO raised three RFQs at D7.3 for D7.2's raw
// materials, one per steel supplier, and signed each, which locked them.
export const RFQS_SIGNED_PROJECT = `${DEV_PROJECT}D7.3 RFQs Signed (Tier 1)`

const rfqsSigned = tier1Stage(
  RFQS_SIGNED_PROJECT,
  "active",
  "2026-12-21T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose PO compared the three raw materials quotes at D7.4,
// picked Tema Metals Ltd and submitted it to the HE to sign.
export const VENDOR_SELECTION_SUBMITTED_PROJECT = `${DEV_PROJECT}D7.4 Vendor Selection Submitted (Tier 1)`

const vendorSelectionSubmitted = tier1Stage(
  VENDOR_SELECTION_SUBMITTED_PROJECT,
  "active",
  "2026-12-22T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose HE signed D7.4, which started D7.5's order to
// Tema Metals Ltd; the PO priced it to the quote and submitted it to the FO.
export const PURCHASE_ORDER_SUBMITTED_PROJECT = `${DEV_PROJECT}D7.5 Purchase Order Submitted (Tier 1)`

const purchaseOrderSubmitted = tier1Stage(
  PURCHASE_ORDER_SUBMITTED_PROJECT,
  "active",
  "2026-12-23T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same order once the FO released the funds and signed: it waits for
// the PO to send it to the vendor.
export const PURCHASE_ORDER_SIGNED_PROJECT = `${DEV_PROJECT}D7.5 Purchase Order Signed (Tier 1)`

const purchaseOrderSigned = tier1Stage(
  PURCHASE_ORDER_SIGNED_PROJECT,
  "active",
  "2026-12-24T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose PO sent the D7.5 order, which started D7.6's
// delivery; the IO logged it and submitted it to QA.
export const INSPECTION_SUBMITTED_PROJECT = `${DEV_PROJECT}D7.6 Inspection Submitted (Tier 1)`

const inspectionSubmitted = tier1Stage(
  INSPECTION_SUBMITTED_PROJECT,
  "active",
  "2026-12-25T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same delivery once QA rejected the sheets and signed: a follow-up
// delivery for them waits for the IO.
export const INSPECTION_FOLLOW_UP_PROJECT = `${DEV_PROJECT}D7.6 Follow-up Delivery (Tier 1)`

const inspectionFollowUp = tier1Stage(
  INSPECTION_FOLLOW_UP_PROJECT,
  "active",
  "2026-12-26T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same project once every order has a locked delivery: the IO
// allocated the passed stock in D7.7, listed the sheets still owed, signed
// and submitted it, which waits for the LO to approve.
export const LEDGER_SUBMITTED_PROJECT = `${DEV_PROJECT}D7.7 Ledger Submitted (Tier 1)`

const ledgerSubmitted = tier1Stage(
  LEDGER_SUBMITTED_PROJECT,
  "active",
  "2026-12-27T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same project once the LO approved D7.7, which opened Workbook 8: the
// Workshop Supervisor checked the shop floor for one shift in D8.2, signed
// and submitted it, which locked it.
export const SHIFT_CHECKED_PROJECT = `${DEV_PROJECT}D8.2 Shift Checked (Tier 1)`

const shiftChecked = tier1Stage(
  SHIFT_CHECKED_PROJECT,
  "active",
  "2026-12-28T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same project with that shift's D8.3 safety briefing submitted by the
// Workshop Supervisor: one technician signed his row, and the log waits for
// the other's signature, which locks it.
export const BRIEFING_SIGNING_PROJECT = `${DEV_PROJECT}D8.3 Briefing Signing (Tier 1)`

const briefingSigning = tier1Stage(
  BRIEFING_SIGNING_PROJECT,
  "active",
  "2026-12-29T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same project with both technicians' signatures on the 21 Jun 2027
// shift's D8.3, which locked it, and that shift's D8.1 work order
// submitted by the Workshop Supervisor with one task signed off and a
// breakdown logged: it waits for the Lead Engineer. The 22 Jun shift is
// briefed, so its work order can be started.
export const WORK_ORDER_SUBMITTED_PROJECT = `${DEV_PROJECT}D8.1 Work Order Submitted (Tier 1)`

const workOrderSubmitted = tier1Stage(
  WORK_ORDER_SUBMITTED_PROJECT,
  "active",
  "2026-12-30T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same project with a D8.4 traveler for the Main Chassis Frame batch,
// a draft: stages 1 to 4 signed off by the Workshop Supervisor, stage 5
// finished and waiting for its sign-off, and stage 6 held because the
// batch needs a D8.5 check before the coat that no locked D8.5 clears yet.
export const BATCH_HELD_PROJECT = `${DEV_PROJECT}D8.4 Batch Held for QC (Tier 1)`

const batchHeld = tier1Stage(
  BATCH_HELD_PROJECT,
  "active",
  "2026-12-31T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same project with the Main Chassis Frame's traveler submitted: all
// six stages signed off, the batch complete and signed by the Workshop
// Supervisor. It waits for the Lead Engineer.
export const TRAVELER_SUBMITTED_PROJECT = `${DEV_PROJECT}D8.4 Traveler Submitted (Tier 1)`

const travelerSubmitted = tier1Stage(
  TRAVELER_SUBMITTED_PROJECT,
  "active",
  "2027-01-01T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same project with D8.5 inspections of the Main Chassis Frame: the
// first locked and held, a weld marked REWORK; a second locked and
// cleared after the rework; and a third submitted by the Workshop
// Supervisor, waiting for the QA Officer.
export const INSPECTIONS_PROJECT = `${DEV_PROJECT}D8.5 Inspections (Tier 1)`

const inspections = tier1Stage(
  INSPECTIONS_PROJECT,
  "active",
  "2027-01-02T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same project with two batches through fabrication: the Main
// Chassis Frame's traveler locked, held by its first D8.5 and cleared by
// the second, and the Hopper Assembly's traveler locked with no check
// needed. D8.6 is the Workshop Supervisor's to close.
export const COMPLETION_READY_PROJECT = `${DEV_PROJECT}D8.6 Ready to close (Tier 1)`

const completionReady = tier1Stage(
  COMPLETION_READY_PROJECT,
  "active",
  "2027-01-03T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with D8.6 submitted and signed by the Workshop Supervisor,
// waiting for the QA Officer, then the Lead Engineer.
export const COMPLETION_SUBMITTED_PROJECT = `${DEV_PROJECT}D8.6 Submitted (Tier 1)`

const completionSubmitted = tier1Stage(
  COMPLETION_SUBMITTED_PROJECT,
  "active",
  "2027-01-04T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with D8.6 locked and Workbook 9 open: the QA Officer's D9.1
// is a draft with the calipers failing, so it cannot be signed yet.
export const QA_PREP_PROJECT = `${DEV_PROJECT}D9.1 Prep with a Fail (Tier 1)`

const qaPrep = tier1Stage(
  QA_PREP_PROJECT,
  "active",
  "2027-01-05T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with D9.1 signed by the QA Officer and locked.
export const QA_LOCKED_PROJECT = `${DEV_PROJECT}D9.1 Locked (Tier 1)`

const qaLocked = tier1Stage(
  QA_LOCKED_PROJECT,
  "active",
  "2027-01-06T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with D9.1 locked and D9.2's Run 1 locked by the QA Officer:
// failed, the weld spatter left on the hopper, or passed.
export const VISUAL_FAILED_PROJECT = `${DEV_PROJECT}D9.2 Run 1 Failed (Tier 1)`

const visualFailed = tier1Stage(
  VISUAL_FAILED_PROJECT,
  "active",
  "2027-01-07T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

export const VISUAL_PASSED_PROJECT = `${DEV_PROJECT}D9.2 Run 1 Passed (Tier 1)`

const visualPassed = tier1Stage(
  VISUAL_PASSED_PROJECT,
  "active",
  "2027-01-08T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with D9.2's Run 1 passed and D9.3's Run 1 measured by the QA
// Officer: submitted with the hopper width out of tolerance, waiting on the
// LE, or approved with every line PASS.
export const AUDIT_SUBMITTED_PROJECT = `${DEV_PROJECT}D9.3 Run 1 Waiting on the LE (Tier 1)`

const auditSubmitted = tier1Stage(
  AUDIT_SUBMITTED_PROJECT,
  "active",
  "2027-01-09T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

export const AUDIT_PASSED_PROJECT = `${DEV_PROJECT}D9.3 Run 1 Passed (Tier 1)`

const auditPassed = tier1Stage(
  AUDIT_PASSED_PROJECT,
  "active",
  "2027-01-10T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with D9.3's Run 1 passed and D9.4's Run 1 approved by the LE
// with the base frame bending past its maximum.
export const LOAD_FAILED_PROJECT = `${DEV_PROJECT}D9.4 Run 1 Failed (Tier 1)`

const loadFailed = tier1Stage(
  LOAD_FAILED_PROJECT,
  "active",
  "2027-01-11T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with the NCR D9.4's failed base frame raised: submitted by the
// QA and waiting on the LE, or decided REWORK and locked.
export const NCR_SUBMITTED_PROJECT = `${DEV_PROJECT}D9.5 NCR Waiting on the LE (Tier 1)`

export const NCR_DECIDED_PROJECT = `${DEV_PROJECT}D9.5 NCR Decided as Rework (Tier 1)`

const ncrSubmitted = tier1Stage(
  NCR_SUBMITTED_PROJECT,
  "active",
  "2027-01-12T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const ncrDecided = tier1Stage(
  NCR_DECIDED_PROJECT,
  "active",
  "2027-01-13T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with the NCR decided as REWORK and its D9.6 rework order
// submitted by the WS and waiting on the QA's red tag, signed by the QA too
// and waiting on the LE, or approved, which started D9.4's Run 2.
export const REWORK_SUBMITTED_PROJECT = `${DEV_PROJECT}D9.6 Rework Waiting on the QA (Tier 1)`

export const REWORK_TAGGED_PROJECT = `${DEV_PROJECT}D9.6 Rework Waiting on the LE (Tier 1)`

export const REWORK_APPROVED_PROJECT = `${DEV_PROJECT}D9.6 Rework Approved (Tier 1)`

const reworkSubmitted = tier1Stage(
  REWORK_SUBMITTED_PROJECT,
  "active",
  "2027-01-14T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const reworkTagged = tier1Stage(
  REWORK_TAGGED_PROJECT,
  "active",
  "2027-01-15T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const reworkApproved = tier1Stage(
  REWORK_APPROVED_PROJECT,
  "active",
  "2027-01-16T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose three inspections all cleared, D9.2's weld spatter
// waived by an NCR locked as USE AS-IS, so the QA can issue D9.7, the
// release certificate; the same with it submitted and waiting on the LE, or
// signed by the LE and waiting on the HE. And one whose D9.3 run failed with
// its NCR still open, so the certificate can't be submitted.
export const RELEASE_READY_PROJECT = `${DEV_PROJECT}D9.7 Certificate Ready to Submit (Tier 1)`

export const RELEASE_OPEN_PROJECT = `${DEV_PROJECT}D9.7 Certificate With D9.3 Open (Tier 1)`

export const RELEASE_SUBMITTED_PROJECT = `${DEV_PROJECT}D9.7 Certificate Waiting on the LE (Tier 1)`

export const RELEASE_LE_SIGNED_PROJECT = `${DEV_PROJECT}D9.7 Certificate Waiting on the HE (Tier 1)`

const releaseReady = tier1Stage(
  RELEASE_READY_PROJECT,
  "active",
  "2027-01-17T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const releaseOpen = tier1Stage(
  RELEASE_OPEN_PROJECT,
  "active",
  "2027-01-18T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const releaseSubmitted = tier1Stage(
  RELEASE_SUBMITTED_PROJECT,
  "active",
  "2027-01-19T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const releaseLeSigned = tier1Stage(
  RELEASE_LE_SIGNED_PROJECT,
  "active",
  "2027-01-20T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same, with D9.7 locked and D9.8 submitted by the QA, waiting on the PM
// to sign the unit out for delivery.
export const DELIVERY_SUBMITTED_PROJECT = `${DEV_PROJECT}D9.8 Delivery Waiting on the PM (Tier 1)`

const deliverySubmitted = tier1Stage(
  DELIVERY_SUBMITTED_PROJECT,
  "active",
  "2027-01-21T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D9.8 signed by the PM: delivery is cleared, so the quality
// page (D9) shows it with its clearance date.
export const DELIVERY_CLEARED_PROJECT = `${DEV_PROJECT}D9.8 Delivery Cleared (Tier 1)`

const deliveryCleared = tier1Stage(
  DELIVERY_CLEARED_PROJECT,
  "active",
  "2027-01-22T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D10.1 submitted by the AE: the modification record waits for
// the Lead Engineer to sign.
export const AS_BUILT_SUBMITTED_PROJECT = `${DEV_PROJECT}D10.1 Submitted (Tier 1)`

const asBuiltSubmitted = tier1Stage(
  AS_BUILT_SUBMITTED_PROJECT,
  "active",
  "2027-01-23T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D10.1 locked by the LE: D10.2 is open for the LE.
export const AUTHORING_OPEN_PROJECT = `${DEV_PROJECT}D10.2 Open (Tier 1)`

const authoringOpen = tier1Stage(
  AUTHORING_OPEN_PROJECT,
  "active",
  "2027-01-24T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with every D10.2 section Approved and submitted by the LE: it
// waits on the Head of Engineering's signature.
export const AUTHORING_SUBMITTED_PROJECT = `${DEV_PROJECT}D10.2 Waiting on the HE (Tier 1)`

const authoringSubmitted = tier1Stage(
  AUTHORING_SUBMITTED_PROJECT,
  "active",
  "2027-01-25T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D10.2 locked by the HE: D10.3 is open for the AE.
export const PACKAGE_OPEN_PROJECT = `${DEV_PROJECT}D10.3 Open (Tier 1)`

const packageOpen = tier1Stage(
  PACKAGE_OPEN_PROJECT,
  "active",
  "2027-01-26T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D10.3 submitted by the AE, its three PDFs uploaded: it
// waits on the Lead Engineer's signature, then the HE's.
export const PACKAGE_SUBMITTED_PROJECT = `${DEV_PROJECT}D10.3 Waiting on the LE (Tier 1)`

const packageSubmitted = tier1Stage(
  PACKAGE_SUBMITTED_PROJECT,
  "active",
  "2027-01-27T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D10.3 locked by the HE: D10.4 is open for CR.
export const VAULT_OPEN_PROJECT = `${DEV_PROJECT}D10.4 Open (Tier 1)`

const vaultOpen = tier1Stage(
  VAULT_OPEN_PROJECT,
  "active",
  "2027-01-28T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D10.4 submitted by CR: it waits on the Head of
// Engineering, whose signature locks the project's archive.
export const VAULT_SUBMITTED_PROJECT = `${DEV_PROJECT}D10.4 Waiting on the HE (Tier 1)`

const vaultSubmitted = tier1Stage(
  VAULT_SUBMITTED_PROJECT,
  "active",
  "2027-01-29T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D10.4 locked by the HE: D10.5 is open for the PM.
export const LESSONS_OPEN_PROJECT = `${DEV_PROJECT}D10.5 Open (Tier 1)`

const lessonsOpen = tier1Stage(
  LESSONS_OPEN_PROJECT,
  "active",
  "2027-01-30T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D10.5 submitted by the PM, two assets and one failure
// recorded: it waits on the Head of Engineering.
export const LESSONS_SUBMITTED_PROJECT = `${DEV_PROJECT}D10.5 Waiting on the HE (Tier 1)`

const lessonsSubmitted = tier1Stage(
  LESSONS_SUBMITTED_PROJECT,
  "active",
  "2027-01-31T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D9.8 locked by the PM: Workbook 11 opens, and
// D11.1 is open for the LO.
export const WAYBILL_OPEN_PROJECT = `${DEV_PROJECT}D11.1 Open (Tier 1)`

const waybillOpen = tier1Stage(
  WAYBILL_OPEN_PROJECT,
  "active",
  "2027-02-01T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D11.1 filled in, every item loaded and the driver's drawn
// signature given: it waits for the LO to sign as the dispatcher.
export const WAYBILL_SIGNED_PROJECT = `${DEV_PROJECT}D11.1 Waiting on the LO (Tier 1)`

const waybillSigned = tier1Stage(
  WAYBILL_SIGNED_PROJECT,
  "active",
  "2027-02-02T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D11.1 locked by the LO: the machine has left and
// D11.2 is open for the IO, one point found damaged.
export const TRANSIT_OPEN_PROJECT = `${DEV_PROJECT}D11.2 Open (Tier 1)`

const transitOpen = tier1Stage(
  TRANSIT_OPEN_PROJECT,
  "active",
  "2027-02-07T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with the damage fixed and D11.2 submitted: it waits on the QA.
export const TRANSIT_SUBMITTED_PROJECT = `${DEV_PROJECT}D11.2 Waiting on the QA (Tier 1)`

const transitSubmitted = tier1Stage(
  TRANSIT_SUBMITTED_PROJECT,
  "active",
  "2027-02-08T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D11.2 locked by the QA: the machine arrived whole
// and D11.3 is open for the Field Engineer.
export const ACCEPTANCE_OPEN_PROJECT = `${DEV_PROJECT}D11.3 Open (Tier 1)`

const acceptanceOpen = tier1Stage(
  ACCEPTANCE_OPEN_PROJECT,
  "active",
  "2027-02-09T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D11.3 submitted, both operators signed on site: it waits
// on the client.
export const ACCEPTANCE_SUBMITTED_PROJECT = `${DEV_PROJECT}D11.3 Waiting on the client (Tier 1)`

const acceptanceSubmitted = tier1Stage(
  ACCEPTANCE_SUBMITTED_PROJECT,
  "active",
  "2027-02-10T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D11.3 locked by the client: D11.4 is open for the
// LO.
export const CERTIFICATE_OPEN_PROJECT = `${DEV_PROJECT}D11.4 Open (Tier 1)`

const certificateOpen = tier1Stage(
  CERTIFICATE_OPEN_PROJECT,
  "active",
  "2027-02-11T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D11.4 submitted by the LO: it waits on the client's
// signature.
export const CERTIFICATE_CLIENT_PROJECT = `${DEV_PROJECT}D11.4 Waiting on the client (Tier 1)`

const certificateClient = tier1Stage(
  CERTIFICATE_CLIENT_PROJECT,
  "active",
  "2027-02-12T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D11.4 signed by the client: it waits on the HE's
// countersignature.
export const CERTIFICATE_HE_PROJECT = `${DEV_PROJECT}D11.4 Waiting on the HE (Tier 1)`

const certificateHe = tier1Stage(
  CERTIFICATE_HE_PROJECT,
  "active",
  "2027-02-13T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D11.4 countersigned by the HE: the machine is
// handed over and D11.5 is open for the FO.
export const BILLING_OPEN_PROJECT = `${DEV_PROJECT}D11.5 Open (Tier 1)`

const billingOpen = tier1Stage(
  BILLING_OPEN_PROJECT,
  "active",
  "2027-02-14T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D11.5 submitted by the FO: it waits on the HE's signature.
export const BILLING_SUBMITTED_PROJECT = `${DEV_PROJECT}D11.5 Waiting on the HE (Tier 1)`

const billingSubmitted = tier1Stage(
  BILLING_SUBMITTED_PROJECT,
  "active",
  "2027-02-15T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose machine left on D11.1 and is past its target with
// nothing arrived: the delivery page shows it overdue.
export const LATE_DELIVERY_PROJECT = `${DEV_PROJECT}D11 Overdue delivery (Tier 1)`

const lateDelivery = tier1Stage(
  LATE_DELIVERY_PROJECT,
  "active",
  "2027-02-16T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with every Workbook 11 tool locked: handed over, and its
// final billing authorized about ten days ago, so the delivery page still
// lists it.
export const BILLED_PROJECT = `${DEV_PROJECT}D11 Delivered and billed (Tier 1)`

const billed = tier1Stage(
  BILLED_PROJECT,
  "active",
  new Date(Date.now() - 226 * 86_400_000).toISOString(),
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D10.6 and D11.5 locked: Workbook 12 opened, and
// D12.1 is open for the LFE.
export const TRAINING_OPEN_PROJECT = `${DEV_PROJECT}D12.1 Open (Tier 1)`

const trainingOpen = tier1Stage(
  TRAINING_OPEN_PROJECT,
  "active",
  "2027-02-17T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D12.1 submitted by the LFE: it waits on the PM's signature.
export const TRAINING_SUBMITTED_PROJECT = `${DEV_PROJECT}D12.1 Waiting on the PM (Tier 1)`

const trainingSubmitted = tier1Stage(
  TRAINING_SUBMITTED_PROJECT,
  "active",
  "2027-02-18T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D12.1 locked: D12.2 is open for the LFE, with Kojo
// Mensah's assessment locked and Akua Boateng's a draft with a task at
// Needs Retraining.
export const COMPETENCY_PROJECT = `${DEV_PROJECT}D12.2 Operators being assessed (Tier 1)`

const competency = tier1Stage(
  COMPETENCY_PROJECT,
  "active",
  "2027-02-19T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// Tier 1 projects with Kojo Mensah's D12.2 locked, so D12.3 is open for the
// PM: ten days into the support window, with one ticket resolved and one
// pending; and in its last 7 days, every ticket resolved, ready to close.
export const SUPPORT_OPEN_PROJECT = `${DEV_PROJECT}D12.3 Support window open (Tier 1)`

const supportOpen = tier1Stage(
  SUPPORT_OPEN_PROJECT,
  "active",
  "2027-02-20T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

export const SUPPORT_FINAL_PROJECT = `${DEV_PROJECT}D12.3 Final week (Tier 1)`

const supportFinal = tier1Stage(
  SUPPORT_FINAL_PROJECT,
  "active",
  "2027-02-21T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project with D10.5 locked by the HE and D11.1 by the LO: D10.6
// is open for CR.
export const HANDOVER_OPEN_PROJECT = `${DEV_PROJECT}D10.6 Open (Tier 1)`

const handoverOpen = tier1Stage(
  HANDOVER_OPEN_PROJECT,
  "active",
  "2027-02-03T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// The same with D10.6 submitted by CR: it waits for the LO to sign, then
// the PM.
export const HANDOVER_SUBMITTED_PROJECT = `${DEV_PROJECT}D10.6 Waiting on the LO (Tier 1)`

const handoverSubmitted = tier1Stage(
  HANDOVER_SUBMITTED_PROJECT,
  "active",
  "2027-02-04T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// Two Tier 1 projects handed over: D10.6 locked by the PM, so Workbook 10
// is complete and the archive page lists them as handed over, the later
// first.
export const HANDED_OVER_PROJECT = `${DEV_PROJECT}D10 Handed Over (Tier 1)`

const handedOver = tier1Stage(
  HANDED_OVER_PROJECT,
  "active",
  "2027-02-06T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

export const HANDED_OVER_EARLIER_PROJECT = `${DEV_PROJECT}D10 Handed Over Earlier (Tier 1)`

const handedOverEarlier = tier1Stage(
  HANDED_OVER_EARLIER_PROJECT,
  "active",
  "2027-02-05T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

// A Tier 1 project whose AE submitted D7.1, the bill of materials, after
// D6.11 closed Workbook 6: it waits for the LE to sign.
export const BOM_SUBMITTED_PROJECT = `${DEV_PROJECT}D7.1 Submitted (Tier 1)`

const bomSubmitted = tier1Stage(
  BOM_SUBMITTED_PROJECT,
  "active",
  "2026-12-19T16:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const acceptanceRevisions = tier1Stage(
  ACCEPTANCE_REVISIONS_PROJECT,
  "active",
  "2026-12-19T14:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const revisionLogSigned = tier1Stage(
  REVISION_LOG_SIGNED_PROJECT,
  "active",
  "2026-12-17T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const feedbackSigned = tier1Stage(
  FEEDBACK_SIGNED_PROJECT,
  "active",
  "2026-12-16T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const minutesSigned = tier1Stage(
  MINUTES_SIGNED_PROJECT,
  "active",
  "2026-12-15T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const presentationSent = tier1Stage(
  PRESENTATION_SENT_PROJECT,
  "active",
  "2026-12-14T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const deliverySent = tier1Stage(
  DELIVERY_SENT_PROJECT,
  "active",
  "2026-12-13T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const finalQaSubmitted = tier1Stage(
  FINAL_QA_SUBMITTED_PROJECT,
  "active",
  "2026-12-12T09:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const renderManifestSubmitted = tier1Stage(
  RENDER_MANIFEST_SUBMITTED_PROJECT,
  "active",
  "2026-12-12T10:00:00Z",
  "Kumasi",
  client,
  "everyone",
  "Meat slicer with a spiked carriage",
  "Slice 200 kg of meat a day with an adjustable blade and a safe hold."
)

const triggerApproved = tier1Stage(
  TRIGGER_APPROVED_PROJECT,
  "active",
  "2026-09-17T09:00:00Z",
  "Accra",
  client,
  "everyone",
  "Small rice mill with destoner",
  "Mill 1 tonne of paddy an hour with a destoner and polisher."
)

export const projects: readonly SeedProject[] = [
  ...toolProjects.map((each) => each.project),
  ...testProjects.map((each) => each.project),
  needsTeam,
  brokenTeam,
  ...stageProjects,
  acceptedAsIs,
  paperSigned,
  triggerWaiting,
  triggerApproved,
  invoiceDrafted,
  invoiceApproved,
  invoiceSentBack,
  invoiceSent,
  bankWaiting,
  bankFee!,
  halfPaid!,
  receiptSent,
  advanceOverdue,
  unblockSubmitted!,
  unblockApproved!,
  overdueLogged!,
  overdueSubmitted!,
  overdueHalted!,
  engineerBooked,
  diagramSubmitted,
  operationsSubmitted,
  drawingSubmitted,
  functionsSubmitted,
  evokedSubmitted,
  functionDiagramSubmitted,
  matrixSubmitted,
  evokedMatrixSubmitted,
  conceptSynthesisSubmitted,
  evokedConceptSynthesisSubmitted,
  believeSubmitted,
  topologySubmitted,
  topologySkipped,
  iconicSubmitted,
  organStructureSubmitted,
  finalOrganStructureSubmitted,
  constructionalRequirementsSubmitted,
  detailedConstructionalRequirementsSubmitted,
  constructionalConceptSubmitted,
  constructionalStructureSubmitted,
  preliminaryLayoutSubmitted,
  definitiveLayoutSubmitted,
  partSpecificationSubmitted,
  cadPartListSubmitted,
  assemblyTreeSubmitted,
  eddmsHubSubmitted,
  standardComponentsSubmitted,
  masterModelSubmitted,
  draftingExecutionSubmitted,
  finalQaSubmitted,
  renderManifestSubmitted,
  deliverySent,
  presentationSent,
  minutesSigned,
  feedbackSigned,
  revisionLogSigned,
  scopeAssessmentSubmitted,
  revisionTicketsSigned,
  revisedTdpSigned,
  revisionQaSentBack,
  revisionQaSubmitted,
  acceptanceSent,
  acceptanceRevisions,
  phaseClosed,
  bomSubmitted,
  procurementSubmitted,
  rfqsSigned,
  vendorSelectionSubmitted,
  purchaseOrderSubmitted,
  purchaseOrderSigned,
  inspectionSubmitted,
  inspectionFollowUp,
  ledgerSubmitted,
  shiftChecked,
  briefingSigning,
  workOrderSubmitted,
  batchHeld,
  travelerSubmitted,
  inspections,
  completionReady,
  completionSubmitted,
  qaPrep,
  qaLocked,
  visualFailed,
  visualPassed,
  auditSubmitted,
  auditPassed,
  loadFailed,
  ncrSubmitted,
  ncrDecided,
  reworkSubmitted,
  reworkTagged,
  reworkApproved,
  releaseReady,
  releaseOpen,
  releaseSubmitted,
  releaseLeSigned,
  deliverySubmitted,
  deliveryCleared,
  asBuiltSubmitted,
  authoringOpen,
  authoringSubmitted,
  packageOpen,
  packageSubmitted,
  vaultOpen,
  vaultSubmitted,
  lessonsOpen,
  lessonsSubmitted,
  waybillOpen,
  waybillSigned,
  transitOpen,
  transitSubmitted,
  acceptanceOpen,
  acceptanceSubmitted,
  certificateOpen,
  certificateClient,
  certificateHe,
  billingOpen,
  billingSubmitted,
  lateDelivery,
  billed,
  trainingOpen,
  trainingSubmitted,
  competency,
  supportOpen,
  supportFinal,
  handoverOpen,
  handoverSubmitted,
  handedOver,
  handedOverEarlier,
]

export function seedProjectNamed(name: string) {
  const found = projects.find((project) => project.name === name)

  if (!found) {
    throw new Error(`No seed project is named ${name}`)
  }

  return found
}
