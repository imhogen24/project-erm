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

export const ENDING_PLAN_PROJECT = "IGA-2026-461"

export const ENDING_PLAN_WORKSPACE = "Gari Roaster Team 2026"

const student = (name: string, email: string, phone: string): SeedPerson => ({
  name,
  email: `${email}@university.example`,
  details: atKnust("student", phone),
})

// Dr. Selorm Agbeko is already a seeded person in seed-data.ts, so Elorm Agbeko is used.
export const elorm = student("Elorm Agbeko", "ending.lead", "+233 24 461 4611")

export const dede = student("Dede Lartey", "ending.second", "+233 24 461 4612")

const project: SeedProject = {
  requestId: ENDING_PLAN_PROJECT,
  name: "Gari Roaster with Chain Drive",
  serviceTrack: "AC-PD",
  workspace: ENDING_PLAN_WORKSPACE,
  team: [
    { person: elorm, role: "PL" },
    { person: dede, role: "DE" },
  ],
  leaderAlso: ["AN", "CA", "TE"],
  details: {
    problemStatement:
      "Traditional gari roasting over an open wood fire exposes operators to heat and smoke and yields uneven gelatinisation. Design a chain-driven rotary roaster with enclosed firebox and consistent paddle agitation.",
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
  calendarDaysAgo: daysSince("2026-12-17"),
  askedDaysAgo: daysSince("2026-12-15"),
}

const endingPlanPath =
  "/w/<the id of Gari Roaster Team 2026, from the address of Your projects>/plan"

const splitPlanPath =
  "/w/<the id of Cassava Washer Team 2026, from the address of Your projects>/plan"

// A team on Capstone Pro (16 weeks, GHS 400 paid by Elorm Agbeko) whose plan ends 10 days
// after the day of seeding.
export const endingPlanSample: Sample = {
  people: [elorm, dede],
  workspaces: [
    {
      name: ENDING_PLAN_WORKSPACE,
      plan: "academy_free",
      owner: elorm,
      members: [dede],
    },
  ],
  project,
  more: async (database: Database, idOf: IdOf) => {
    const { seedSettledPlan } = await import("../seed-settled-plan")

    await seedSettledPlan(database, {
      workspace: ENDING_PLAN_WORKSPACE,
      bought: "capstone_pro_16",
      payerId: await idOf(elorm.email),
      endsInDays: 10,
    })
  },
  previews: [
    {
      screen: "Plan, ending in 10 days (RDP-461)",
      loginAs: elorm.email,
      path: endingPlanPath,
      expect:
        'A light orange note above the boxes says "Capstone Pro ends on <10 days from seeding>." with the orange button Add weeks at its right. The box Plan says Capstone Pro, Until that day, Active projects 1 of 3, Closing fee Included. Payments lists Elorm Agbeko, Capstone Pro, 16 weeks, GHS 400. As ending.second@university.example, the same light orange note appears without Add weeks. Check light, dark, keyboard alone and 375px.',
    },
    {
      screen: "Plan, cancelling a part-paid purchase (RDP-461)",
      loginAs: "plan.lead@university.example",
      path: splitPlanPath,
      expect:
        'In the box Purchase, Cancel purchase (secondary) opens "Cancel the purchase of Capstone Pro?" and says "IMHOGEN will refund GHS 200 to the 2 people who paid." Confirming cancels the purchase, moves focus to Plan, and Compare plans offers Buy Capstone Pro and Buy Studio AI again. Reset the database afterwards.',
    },
    {
      screen: "Finance Payments, plans filter and refunding a plan (RDP-461)",
      loginAs: "finance@imhogen.example",
      path: "/finance/payments?for=plans",
      expect:
        'The filter For (All, Projects, Plans) is beside State and kept in the address. Plans lists Gari Roaster Team 2026 (Paid, Capstone Pro, 16 weeks, GHS 400) and Cassava Washer Team 2026 (Part paid, GHS 200; To refund shows GHS 200 after cancelling its purchase). Opening Gari Roaster Team 2026 shows Workspace, Owner (Elorm Agbeko), Bought, Price, Received, Refunded (GHS 0), Plan given, Plan before (Academy Free), Projects finished meanwhile (0), Charges, History, and Refund the plan (destructive). Refunding requires a reason, puts Gari Roaster Team 2026 back on Academy Free, and puts a line in its team\'s bell. As ops@imhogen.example, ending.lead@university.example or supervisor.cl3@university.example, both addresses say "Page not found".',
    },
  ],
}
