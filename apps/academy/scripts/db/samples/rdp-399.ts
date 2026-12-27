import { workingDaysWaited } from "@/lib/working-days"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import type { Sample } from "./sample"

export const THESIS_PROJECT = "IGA-2026-399"

// A student who writes the thesis of a product design project alone.
export const thesisLead: SeedPerson = {
  name: "Yaa Ofori",
  email: "thesis.lead@university.example",
  details: atKnust("student", "+233 27 123 4567"),
}

// How many working days ago a day of the project's calendar was, for the steps that
// count back from today.
export const daysSince = (day: string) =>
  workingDaysWaited(new Date(`${day}T09:00:00Z`), new Date())

// Only its thesis is still to be written.
export const thesisSample: Sample = {
  people: [thesisLead],
  workspaces: [
    {
      name: "Peeler Thesis Team 2026",
      plan: "academy_free",
      owner: thesisLead,
      members: [],
    },
  ],
  project: {
    requestId: THESIS_PROJECT,
    name: "Cassava Peeler with Drip Tray",
    serviceTrack: "AC-PD",
    workspace: "Peeler Thesis Team 2026",
    team: [{ person: thesisLead, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA", "TE"],
    details: {
      problemStatement:
        "Water and peel run off small peelers onto the workshop floor, where people slip. Design a peeler that catches both in a tray one person can lift off and empty.",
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
  },
  // Loaded only when it runs: the steps need the whole app, and read this file.
  more: async (database, idOf) => {
    const { seedThesis } = await import("../seed-thesis")

    await seedThesis(database, idOf)
  },
  previews: [
    {
      screen: "Thesis, the list of chapters (RDP-399)",
      loginAs: thesisLead.email,
      path: "/projects/<the id of IGA-2026-399, from its tile>/thesis",
      expect:
        'Under Checks and sign-off in the last phase, Thesis, then the folder Chapters. The page lists CH-01 to CH-10: "2 Concept Synthesis & Selection" is Drafting with 10 pages, others are Not started. Totals say 10, 3 / 10 and 20. As supervisor.cl3@university.example it reads the same. As ops@imhogen.example the address says "Page not found", and so it does on IGA-2026-008, whose last phase has not opened and whose menu shows Thesis greyed. Check light, dark, the keyboard alone and 375px, where each row is a card.',
    },
    {
      screen: "A chapter of the thesis (RDP-399)",
      loginAs: thesisLead.email,
      path: "/projects/<the id of IGA-2026-399>/tools/02G-CH-03",
      expect:
        'CH-03 Purpose & Master Design Spec with two sections, each a block as wide as the box. Move down and Move up change their order, and a canvas goes with its section. Remove asks first. A new section with only a heading says "Write a text or add a picture.", and a picture with no caption "Say what the picture shows." What is typed is there after a reload. CH-10 has References, where Standards and methods offers ISO 12100; CH-09 has none. CH-01 has a Cover picture. As supervisor.cl3@university.example it is text with nothing to type in. Reset the database afterwards.',
    },
    {
      screen: "Chapters that are left out (RDP-399)",
      loginAs: "research.lead@university.example",
      path: "/projects/<the id of IGA-2026-013>/thesis",
      expect:
        'CH-07 is Left out with "P6 was skipped." and CH-08 with "P7 was skipped.". Neither is a link nor in the menu, and /tools/04H-CH-07 says "Page not found". CH-09 has number 6, and Totals say 8 chapters.',
    },
  ],
}
