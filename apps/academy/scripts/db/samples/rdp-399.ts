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
        'Under Checks and sign-off in the last phase, Thesis, Parity & TDP Index, Portfolio & Vault Lock, then the folder Chapters. The page lists CH-01 to CH-10: CH-03 is Ready and Approved, "2 Concept Synthesis & Selection" is Ready and Waiting for the supervisor with 10 pages, CH-02 is Drafting, others are Not started. Totals say 10, Ready 2 / 10, Approved 1 / 10 and 20 pages. As supervisor.cl3@university.example it reads the same. As ops@imhogen.example the address says "Page not found", and so it does on IGA-2026-008, whose last phase has not opened and whose menu shows Thesis greyed. Check light, dark, the keyboard alone and 375px, where each row is a card.',
    },
    {
      screen: "A chapter of the thesis (RDP-399)",
      loginAs: thesisLead.email,
      path: "/projects/<the id of IGA-2026-399>/tools/02G-CH-03",
      expect:
        'CH-03 Purpose & Master Design Spec with two sections, each a block as wide as the box. Move down and Move up change their order, and a canvas goes with its section. Remove asks first. A new section with only a heading says "Write a text, pick approved work or add a picture.", and a picture with no caption "Say what the picture shows." What is typed is there after a reload. CH-10 has References, where Standards and methods offers ISO 12100; CH-09 has none. CH-01 has a Cover picture and a Photo of the prototype as built. As supervisor.cl3@university.example it is text with nothing to type in. Reset the database afterwards.',
    },
    {
      screen: "The review of a chapter (RDP-401)",
      loginAs: mensahBonsu.email,
      path: "/projects/<the id of IGA-2026-399>/tools/02G-CH-04",
      expect:
        'Above the sheet the box Review: Ready, Waiting for the supervisor, Yaa Ofori and the day, with Approve and Ask for revisions. Ask for revisions with no text says "Say what needs changing."; with one the box says Revisions needed over What to change. As thesis.lead@university.example the same text is above the sheet, typing keeps it, and Ready for review hands CH-04 over again. On CH-02 Ready for review asks "Hand over CH-02 for review?"; typing afterwards makes it Drafting. Another word in CH-03 says Changed since approved, and the old word back says Approved. Reset the database afterwards.',
    },
    {
      screen: "Defence feedback on a thesis (RDP-401)",
      loginAs: mensahBonsu.email,
      path: "/projects/<the id of IGA-2026-399>/thesis",
      expect:
        'Defence feedback has FB-03 Answered with Close and Ask again, FB-04 Open with Close, then FB-01 and FB-02 Closed. Feedback totals say 2 and 2 / 4. Log feedback on the empty form says "Write what was said.", "Pick at least one chapter." and "Pick at least one owner."; a new point is FB-05. As thesis.lead@university.example FB-04 has Answer. On the page of P7, Parity & TDP Index and Portfolio & Vault Lock are Not started before the 10 chapters, G-7.1 passes ("6 of 6"), G-7.2 ("8 of 23"), G-7.3 ("0 of 5"), G-7.4 ("0 of 6"), T-1 ("1 / 10 approved") and T-2 ("2 open") all fail, and Submit for review is off. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "A thesis that waits, in Phases to review (RDP-401)",
      loginAs: mensahBonsu.email,
      path: "/reviews",
      expect:
        "The box Thesis has one row: Cassava Peeler with Drip Tray, IGA-2026-399, CH-04 with Waiting for the supervisor as a ring and its word, FB-03, 2 working days on the day the database was seeded, and Review, which opens the page Thesis. The number under the title and in the menu counts it once.",
    },
    {
      screen: "Parts of approved work in a chapter (RDP-400)",
      loginAs: thesisLead.email,
      path: "/projects/<the id of IGA-2026-399>/tools/02G-CH-04",
      expect:
        'From approved work holds "P4.3 Believe & Pugh: Weighted Pugh matrix, version 1", a link to its screen. Change opens a list of the parts of P2 only; typing "pugh" leaves those of P4.3. Without a pick the chapter says "Pick at least one part of the approved work." On the page Thesis CH-04 has "P2 Concepts, version 1" and CH-05 "P3 Layout and calculations, version 1". CH-03 has the specification table and the context diagram. CH-10 has Files to attach, which offers "None" as no approved screen holds a PDF. As supervisor.cl3@university.example a pick is only a link.',
    },
    {
      screen: "Limitations and future work in a chapter (RDP-400)",
      loginAs: thesisLead.email,
      path: "/projects/<the id of IGA-2026-399>/tools/02G-CH-09",
      expect:
        'Under the form, Limitations and future work with TST-06, "At most 0 drops/min", "4 drops/min" and its two texts. From approved work offers the parts of P1 to P6. As research.lead@university.example, /tools/04H-CH-09 of IGA-2026-013 names P5 Feasibility with "The numbers are clear. Write it up.", and P6 and P7 as Skipped.',
    },
    {
      screen: "Export PDF of the whole thesis (RDP-402)",
      loginAs: thesisLead.email,
      path: "/projects/<the id of IGA-2026-399>/thesis",
      expect:
        'Export PDF beside the title says "Making the PDF…", then downloads "Thesis - Cassava Peeler with Drip Tray.pdf", also with the keyboard alone. It starts with a title sheet with Yaa Ofori as Project leader and Draft with the date of today, then Contents, where each line has the page its heading is on. "Table 1.1 Master design specification (P1.6, approved version 1)" is on pages that lie on their side, and the Pugh matrix is Table 2.1. CH-09 has Limitations and future work with TST-06, and chapters nobody started say "Not written yet." A pale IMHOGEN ACADEMY FREE runs across every page. As supervisor.cl3@university.example it is the same file. As ops@imhogen.example /api/projects/<the id>/thesis/pdf says "Page not found", and signed out it leads to Sign in. Check light, dark and 375px.',
    },
    {
      screen: "Export PDF of one chapter (RDP-402)",
      loginAs: thesisLead.email,
      path: "/projects/<the id of IGA-2026-399>/tools/02G-CH-04",
      expect:
        'Export in the top bar, then PDF, downloads "CH-04 Concept Synthesis & Selection - Cassava Peeler with Drip Tray.pdf": the chapter alone, numbered 2 with Table 2.1 as in the thesis, with the watermark.',
    },
    {
      screen: "Export PDF of a thesis on Capstone Pro (RDP-402)",
      loginAs: "research.lead@university.example",
      path: "/projects/<the id of IGA-2026-013>/thesis",
      expect:
        'The thesis of Biogas Dryer for Cassava Peels has no watermark. After the contents comes Abstract, Executive Brief & Scope Boundaries with "What this research covers", and CH-07 and CH-08 are nowhere in it. Its conclusions name P5 Feasibility, and P6 and P7 as Skipped.',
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
