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

export const PLAN_PROJECT = "IGA-2026-460"

export const PLAN_WORKSPACE = "Cassava Washer Team 2026"

const student = (name: string, email: string, phone: string): SeedPerson => ({
  name,
  email: `${email}@university.example`,
  details: atKnust("student", phone),
})

export const abla = student("Abla Mensah", "plan.lead", "+233 24 460 4601")

export const yaw = student("Yaw Tetteh", "plan.second", "+233 24 460 4602")

// Another sample has an Adjoa Sarpong already.
export const adjoa = student("Adjoa Darko", "plan.third", "+233 24 460 4603")

export const kwame = student("Kwame Ofori", "plan.fourth", "+233 24 460 4604")

const project: SeedProject = {
  requestId: PLAN_PROJECT,
  name: "Cassava Washer with Foot Treadle",
  serviceTrack: "AC-PD",
  workspace: PLAN_WORKSPACE,
  team: [
    { person: abla, role: "PL" },
    { person: yaw, role: "DE" },
    { person: adjoa, role: "CA" },
    { person: kwame, role: "TE" },
  ],
  leaderAlso: ["AN"],
  details: {
    problemStatement:
      "Peeled cassava is washed by hand in basins, which takes three people and uses the same water all morning. Design a washer that one person drives with a foot treadle and that needs no power.",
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

const path =
  "/w/<the id of Cassava Washer Team 2026, from the address of Your projects>/plan"

// A team on Academy Free that buys Capstone Pro for 16 weeks and splits its price between
// four. Two of them have paid their share.
export const planSample: Sample = {
  people: [abla, yaw, adjoa, kwame],
  workspaces: [
    {
      name: PLAN_WORKSPACE,
      plan: "academy_free",
      owner: abla,
      members: [yaw, adjoa, kwame],
    },
  ],
  project,
  // Loaded only when it runs: the steps need the whole app, and read this file.
  more: async (database: Database, idOf: IdOf) => {
    const { seedPlanPurchase } = await import("../seed-plan-purchase")

    await seedPlanPurchase(database, {
      workspace: PLAN_WORKSPACE,
      bought: "capstone_pro_16",
      startedAt: new Date("2026-12-21T10:00:00Z"),
      remindedAt: new Date("2026-12-23T10:30:00Z"),
      payers: [await idOf(abla.email), await idOf(yaw.email)],
      others: [await idOf(adjoa.email), await idOf(kwame.email)],
    })
  },
  previews: [
    {
      screen: "Plan, with a purchase that is part paid (RDP-460)",
      loginAs: abla.email,
      path,
      expect:
        'Plan is last in the group Work of the menu. The box Plan says Academy Free, 1 of 1 active projects and a closing fee of GHS 200 for each project. Purchase is the panel with the light: Part paid with its ring, a dial with 2 of its 4 parts lit, Left to pay GHS 200 in large figures, Paid GHS 200, Price GHS 400 and For "Capstone Pro, 16 weeks". Shares says "2 of 4 shares paid": Abla Mensah and Yaw Tetteh GHS 100 Paid, Adjoa Darko and Kwame Ofori GHS 100 Waiting. Plans has all three plans with the prices of the public website, the chip Your plan beside Academy Free, and no button, as money has counted; Change is gone for the same reason. Payments has two rows, For Capstone Pro, 16 weeks. Pay all that is left, GHS 200 is the one white button, beside Cancel purchase. On Your projects the greyed Start new project has the link See plans. As supervisor.cl3@university.example the address says "Page not found". Check light, dark, the keyboard alone and 375px, where the buttons are as wide as the panel.',
    },
    {
      screen: "Paying a plan on the practice page (RDP-460)",
      loginAs: adjoa.email,
      path,
      expect:
        "Pay my share, GHS 100 opens Practice payment, which names the workspace. After Pay, 3 of 4 shares are paid and only Pay all that is left, GHS 100 is there. That puts the workspace on Capstone Pro: the card in the menu says Pro, Until is 112 days from today with today counted, Purchase and Shares are gone, and the bell of all four says so. As plan.lead@university.example, Start new project works again, and Plans has Add weeks in Capstone Pro and Buy Studio AI, whose dialog says that the days of Capstone Pro are not paid back. Until money has counted for the new purchase, Change opens the same dialog. Reset the database afterwards.",
    },
    {
      screen: "Choosing a plan as a student signs up (RDP-460)",
      path: "/sign-up?as=student",
      expect:
        "After the email is confirmed, Set up your account has the field Plan after Workspace Name, on Academy Free. With Capstone Pro the new workspace is on Academy Free, and the page Plan opens with the dialog Buy Capstone Pro. For Lecturer / Faculty Supervisor there is no field Plan.",
    },
  ],
}
