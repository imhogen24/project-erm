import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { daysSince } from "../seed-product-phases"
import { portfolioPreviews } from "../sample-portfolio"
import type { Sample } from "./sample"

export const FINISHED_PROJECT = "IGA-2026-410"

export const FOOT_PEDAL_PROJECT = "IGA-2026-410-2"

export const GRATER_WORKSPACE = "Grater Portfolio Team 2026"

export const portfolioLead: SeedPerson = {
  name: "Adjoa Sarpong",
  email: "portfolio.lead@university.example",
  details: atKnust("student", "+233 27 234 5678"),
}

export const portfolioMember: SeedPerson = {
  name: "Kojo Asare",
  email: "portfolio.member@university.example",
  details: atKnust("student", "+233 27 345 6789"),
}

const common = {
  serviceTrack: "AC-PD",
  workspace: GRATER_WORKSPACE,
  team: [
    { person: portfolioLead, role: "PL" },
    { person: portfolioMember, role: "CA" },
  ],
  leaderAlso: ["DE", "AN"],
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
} satisfies Partial<SeedProject>

// The second project, created in `more` once Cassava Grater with Safety Guard
// receives its final approval and frees the workspace's single Academy Free slot.
export const waitingProject: SeedProject = {
  ...common,
  requestId: FOOT_PEDAL_PROJECT,
  name: "Cassava Grater with Foot Pedal",
  details: {
    problemStatement:
      "Operators at small grating mills feed roots with both hands while holding a toggle switch, risking hand injury. Design a foot-pedal controlled grater that stops the drum the moment the pedal is released.",
    academicLevel: "final_year_capstone",
    defenceDate: "2027-01-04",
    durationWeeks: 16,
    output: "machine",
  },
}

// Two projects on Academy Free: one finished by its final approval, and one
// whose P7 waits for final approval from the supervisor.
export const finalApprovalSample: Sample = {
  people: [portfolioLead, portfolioMember],
  workspaces: [
    {
      name: GRATER_WORKSPACE,
      plan: "academy_free",
      owner: portfolioLead,
      members: [portfolioMember],
    },
  ],
  project: {
    ...common,
    requestId: FINISHED_PROJECT,
    name: "Cassava Grater with Safety Guard",
    details: {
      problemStatement:
        "Open-hopper cassava graters expose operators' hands to the rotating drum during clearing and feeding. Design a grater with an interlocked safety guard that stops the drum when lifted.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-01-04",
      durationWeeks: 16,
      output: "machine",
    },
  },
  more: async (database, idOf) => {
    const { seedFinalApproval } = await import("../seed-final-approval")

    await seedFinalApproval(database, idOf)
  },
  previews: [
    {
      screen: "Giving the final approval on the last phase (RDP-410)",
      loginAs: mensahBonsu.email,
      path: "/projects/<the id of IGA-2026-410-2, from /reviews>/phases/02G",
      expect:
        'P7 Thesis and closing of Cassava Grater with Foot Pedal is in review with the button Give final approval (no mention of a closing fee). Clicking it opens the dialog "Give P7 Thesis and closing its final approval?" with the line "This finishes the project. Nothing in it can be changed afterwards." and Give final approval. After approving, Overview shows Finished with its ring beside "Final approval <today>, Dr. K. Mensah-Bonsu", Close project is not there, and every phase is Approved. Reset the database afterwards.',
    },
    {
      screen: "A finished project after its final approval (RDP-410)",
      loginAs: portfolioLead.email,
      path: "/projects/<the id of IGA-2026-410, from its tile>",
      expect:
        'In Your projects, Cassava Grater with Safety Guard shows Finished (after the active project). On Overview, Finished with its ring stands beside "Final approval 21 Dec 2026, Dr. K. Mensah-Bonsu", and Close project is gone. Team, Calendar, Limits and Project form show no button that changes anything, and a screen such as P1.1 Design Brief has no box to write a comment while its screens, PDFs, data download and thesis still open. Once Cassava Grater with Foot Pedal also has its final approval, Start new project in Your projects is open again. Check light, dark, the keyboard alone and 375px.',
    },
    ...portfolioPreviews,
  ],
}
