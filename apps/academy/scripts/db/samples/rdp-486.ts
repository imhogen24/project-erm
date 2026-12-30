import { createFakeTransport } from "@imhogen/engine/email"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { toolRecords } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { MASTER_SPEC } from "@/lib/tool-id"
import { sampleSpec } from "@/samples/spec"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"

import {
  atKnust,
  firstPhase,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

export const GATE_PROJECT = "IGA-2026-486"

const WORKSPACE = "Folding Peeler Team 2026"

const student = (name: string, email: string, phone: string): SeedPerson => ({
  name,
  email: `${email}@university.example`,
  details: atKnust("student", phone),
})

export const gateLead = student("Adwoa Safo", "gate.lead", "+233 24 486 4861")

const second = student("Kwaku Addo", "gate.second", "+233 24 486 4862")

const project: SeedProject = {
  requestId: GATE_PROJECT,
  name: "Cassava Peeler and Grater with a Folding Frame for Processing Cooperatives in the Ashanti Region",
  serviceTrack: "AC-PD",
  workspace: WORKSPACE,
  team: [
    { person: gateLead, role: "PL" },
    { person: second, role: "CA" },
  ],
  leaderAlso: ["DE"],
  details: {
    problemStatement:
      "Cooperatives share one peeler between several villages, and its fixed frame needs a truck. Design a peeler and grater whose frame folds, so two people lift it onto a motor tricycle and set it up level.",
    academicLevel: "final_year_capstone",
    defenceDate: "2027-04-26",
    durationWeeks: 16,
    output: "machine",
  },
  teamKind: "university_course",
  group: "knustMechanical",
  supervisor: {
    name: mensahBonsu.name,
    email: mensahBonsu.email,
    phone: "+233 50 123 4567",
    title: "Senior Lecturer (Course PM)",
  },
  supervisorAccepted: mensahBonsu,
  proposedFrom: "2027-01-04",
  isAgreed: true,
  calendarDaysAgo: 5,
  askedDaysAgo: 6,
}

const OF = { workbook: "02A" } as const

// The lead signs the finished work, and then an answer goes missing and a document is
// taken off. Only while nobody has signed, also no work that changed since, so what
// somebody changed by hand stays.
async function signThenChange(database: Database, idOf: IdOf): Promise<void> {
  const found = await sampleProject(database, GATE_PROJECT)

  if (!found || found.status !== "active") {
    return
  }

  const projectId = found.id

  // Seeding never sends a real email.
  const ctx = {
    database,
    actor: await idOf(gateLead.email),
    transport: createFakeTransport(),
  }

  const view = await readPhase({ ctx, input: { projectId, ...OF } })

  const lead = view.signOffs.find(({ key }) => key === "PL")

  const isSigned = view.signOffs.some(
    ({ decision, isChanged }) => decision === "Approved" || isChanged
  )

  if (
    view.state !== "open" ||
    !view.isComplete ||
    isSigned ||
    lead?.signAs !== "PL"
  ) {
    return
  }

  await signPhase({
    ctx,
    input: {
      projectId,
      ...OF,
      role: "PL",
      version: view.version,
      comment: "",
    },
  })

  const recordId = await currentRecordId(database, projectId, MASTER_SPEC)

  const [record] = await database
    .select({ updatedAt: toolRecords.updatedAt, payload: toolRecords.payload })
    .from(toolRecords)
    .where(eq(toolRecords.id, recordId!))

  await saveScreen({
    ctx,
    input: {
      projectId,
      toolId: MASTER_SPEC,
      // What the app filled in itself cannot be written back.
      values: {
        ...Object.fromEntries(
          Object.keys(sampleSpec).map((key) => [key, record!.payload[key]!])
        ),
        specifications: tableOf(record!.payload, "specifications").map((row) =>
          row.id === "DS-004" ? { ...row, unit: "" } : row
        ),
      },
      expectedUpdatedAt: record!.updatedAt,
    },
  })
  await tickRelease({
    ctx,
    input: { projectId, ...OF, item: "REL-03", isChecked: false },
  })
}

const path = "/projects/<the id of IGA-2026-486, from its tile>/phases/02A"

// A team whose first phase misses one thing of every kind, so its page has every reason
// that keeps Submit for review off, and whose name is long.
export const missingSample: Sample = {
  people: [gateLead, second],
  workspaces: [
    {
      name: WORKSPACE,
      plan: "capstone_pro",
      owner: gateLead,
      members: [second],
    },
  ],
  project,
  screens: [{ requestId: GATE_PROJECT, records: firstPhase(gateLead, second) }],
  reviews: [{ requestId: GATE_PROJECT, limits: [], releasedBy: gateLead }],
  more: signThenChange,
  previews: [
    {
      screen: "What a phase still needs (RDP-486)",
      loginAs: gateLead.email,
      path,
      expect:
        'The panel at the top, "What is missing", has a dial with how many checks passed and one row for each thing: P1.6 Master Design Spec with "1 answer missing: Master design specification, DS-004, Unit", 1 check that fails, G-1.3, 1 document that is not ticked with REL-03, "Nobody is AN Analysis & Simulation Engineer", 1 signature that no longer counts for PL, and 1 signature that is missing for DE. Each row opens where it is put right: the first one ends at Unit of DS-004, in view, red and with the cursor in it, and so do the underlined words "1 answer missing" in Screens. Submit for review is off, with Check completeness beside it: it lists the missing Unit of DS-004. Fill in Unit of DS-004 on P1.6 with mm: the bar says "Saved" with the time and stays in view, and back on the phase that row says what is left, or is gone. Under the panel are Screens and Checks beside Sign-off and Release list, and on a phone one under the other. /phases/02B says "Opens when P1 is approved", as its row on Overview does, and who must act. Check light, dark, the keyboard alone and 390px.',
    },
    {
      screen: "A phase that waits for its supervisor (RDP-486)",
      loginAs: mensahBonsu.email,
      path: "/projects/<the id of IGA-2026-007, from /reviews>/phases/02A",
      expect:
        '"Waits for your decision" with all six checks passed and who submitted it, and a bar over the lower edge of the page that stays in view: 6 of 6 checks passed, Send back and Approve, the only white button. As cad.specialist@university.example the panel says "Waits for Dr. K. Mensah-Bonsu to approve it or send it back" and there is no bar.',
    },
  ],
}
