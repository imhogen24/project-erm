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

export const VOUCHER_PROJECT = "IGA-2026-450"

const WORKSPACE = "Tilting Hopper Team 2026"

export const voucherLead: SeedPerson = {
  name: "Ama Boatemaa",
  email: "voucher.lead@university.example",
  details: atKnust("student", "+233 24 450 4501"),
}

const project: SeedProject = {
  requestId: VOUCHER_PROJECT,
  name: "Cassava Grater with Tilting Hopper",
  serviceTrack: "AC-PD",
  workspace: WORKSPACE,
  team: [{ person: voucherLead, role: "PL" }],
  leaderAlso: ["DE", "AN", "CA", "TE"],
  details: {
    problemStatement:
      "People lift 25 kg sacks above their shoulders to fill a grater. Design one whose hopper tilts to the ground, is filled there and swings up again with one hand.",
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

const path = "/projects/<the id of IGA-2026-450, from its tile>/closing-fee"

// A student on Academy Free whose last phase is open and whose department has paid for
// ten teams. Nothing of the closing fee is paid.
export const voucherSample: Sample = {
  people: [voucherLead],
  workspaces: [
    {
      name: WORKSPACE,
      plan: "academy_free",
      owner: voucherLead,
      members: [],
    },
  ],
  project,
  // Loaded only when it runs: the steps need the whole app, and read this file.
  more: async (database: Database, idOf: IdOf) => {
    const { seedVoucherFee } = await import("../seed-voucher-fee")

    await seedVoucherFee(database, idOf)
  },
  previews: [
    {
      screen: "Using a voucher (RDP-450)",
      loginAs: voucherLead.email,
      path,
      expect:
        'Not paid, with Start payment and Use a voucher. Use voucher on the empty form says "Type the voucher code."; HW3N-8TBC-6PYE, which was stopped, and any other code say "This code does not work for this project. Check it with your department contact." under the marked field, and the message goes as you type. "k7qw 4mzt 9rxa" settles the fee: the state says Paid and has the focus, Fee has For "This project" and Paid with "A voucher from Mechanical, KNUST", and no button is left. Export PDF on the page Thesis then has no watermark. As finance@imhogen.example the voucher says Used 1 of 10 and lists the project; as department.contact@university.example Mechanical shows "9 of 10 left". Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "A voucher that was taken back (RDP-450)",
      loginAs: "finance@imhogen.example",
      path: "/finance/payments",
      expect:
        'After the voucher was used, open Cassava Grater with Tilting Hopper: Paid, Paid with "Voucher from Mechanical, KNUST", and Take the voucher back, which asks for a reason. Afterwards the state is Refunded, the voucher says Used 0 of 10 with two new lines in its History, and as voucher.lead@university.example Closing fee says Refunded, with Start payment and Use a voucher, and the thesis has its watermark again. Reset the database afterwards.',
    },
  ],
}
