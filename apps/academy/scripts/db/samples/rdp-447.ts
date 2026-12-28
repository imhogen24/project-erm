import type { Database } from "@/db"

import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { daysSince } from "../seed-product-phases"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

export const CLOSING_FEE_PROJECT = "IGA-2026-447"

const WORKSPACE = "Folding Stand Team 2026"

const student = (name: string, email: string, phone: string): SeedPerson => ({
  name,
  email: `${email}@university.example`,
  details: atKnust("student", phone),
})

export const feeLead = student("Afia Konadu", "fee.lead", "+233 24 447 4471")

const kwabena = student("Kwabena Osei", "fee.second", "+233 24 447 4472")

const maame = student("Maame Asiedu", "fee.third", "+233 24 447 4473")

const kofi = student("Kofi Baah", "fee.fourth", "+233 24 447 4474")

const project: SeedProject = {
  requestId: CLOSING_FEE_PROJECT,
  name: "Cassava Grater with Folding Stand",
  serviceTrack: "AC-PD",
  workspace: WORKSPACE,
  team: [
    { person: feeLead, role: "PL" },
    { person: kwabena, role: "DE" },
    { person: maame, role: "CA" },
    { person: kofi, role: "TE" },
  ],
  leaderAlso: ["DE", "AN"],
  details: {
    problemStatement:
      "Graters at weekly markets stand on loose blocks because a fixed frame does not fit on a motor tricycle. Design a grater on a stand that one person folds, carries and sets up level in five minutes.",
    academicLevel: "final_year_capstone",
    defenceDate: "2027-01-04",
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
  proposedFrom: "2026-09-14",
  isAgreed: true,
  calendarDaysAgo: daysSince("2026-09-11"),
  askedDaysAgo: daysSince("2026-09-09"),
}

const path = "/projects/<the id of IGA-2026-447, from its tile>/closing-fee"

// A team on Academy Free whose last phase has just opened, and nobody has started the
// payment of its closing fee.
export const closingFeeSample: Sample = {
  people: [feeLead, kwabena, maame, kofi],
  workspaces: [
    {
      name: WORKSPACE,
      plan: "academy_free",
      owner: feeLead,
      members: [kwabena, maame, kofi],
    },
  ],
  project,
  // Loaded only when it runs: the steps need the whole app, and read this file.
  more: async (database: Database, idOf: IdOf) => {
    const { seedClosingFee } = await import("../seed-closing-fee")

    await seedClosingFee(database, idOf)
  },
  previews: [
    {
      screen: "Closing fee, before the payment is started (RDP-447)",
      loginAs: feeLead.email,
      path,
      expect:
        'Closing fee is in the menu after Limits, and the page of P7 says "The closing fee is not settled yet." with a link to it. The chip says Not paid, and Fee has GHS 200, Paid GHS 0 and Left to pay GHS 200. Payments says "No payments yet". Start payment asks "Start the payment of GHS 200?" and brings the button Pay all that is left, GHS 200, with the focus on it. Before that, fee.third@university.example sees no button. As ops@imhogen.example the address says "Page not found", and so it does on IGA-2026-437, whose last phase has not opened. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Paying the closing fee on the practice page (RDP-447)",
      loginAs: maame.email,
      path,
      expect:
        'Once fee.lead@university.example has started the payment, Pay all that is left, GHS 200 opens Practice payment with Pay, Fail and Leave it. After Fail the page says "The payment did not go through. Nothing was taken by Academy. Try again." and the button is still there. After Leave it, it says "We are checking your payment. This page updates when it arrives." After Pay the chip says Paid, Settled has the day, Payments has a row of Maame Asiedu, the bell of all four and of the supervisor says "The closing fee of Cassava Grater with Folding Stand is paid", and Export PDF on the page Thesis has no watermark. Reset the database afterwards.',
    },
    {
      screen: "Closing fee, as the supervisor reads it (RDP-447)",
      loginAs: mensahBonsu.email,
      path: "/projects/<the id of IGA-2026-410-2, from /reviews>/closing-fee",
      expect:
        "The fee of Cassava Grater with Foot Pedal is Paid, settled 17 Dec 2026, with one payment of GHS 200 by Kojo Asare with Mobile Money, and no button. An observer on a project sees only the box Fee.",
    },
  ],
}
