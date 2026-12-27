import { DESIGN_BASIS } from "@/lib/tool-id"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { sampleDesignBasis } from "../seed-design-basis"
import type { Sample } from "./sample"

// A team that designs a line that does not exist yet, the sample of workbook 03C.
const adwoaSarpong: SeedPerson = {
  name: "Adwoa Sarpong",
  email: "flow.lead@university.example",
  details: atKnust("student", "+233 28 765 4321"),
}

const requestId = "IGA-2026-414"

const workspace = "Flour Line Design Team 2026"

export const flourLine: Sample = {
  people: [adwoaSarpong],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: adwoaSarpong,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "1,000 kg/hr Flash-Dried HQCF Cassava Flour Line",
    serviceTrack: "AC-PR-B",
    workspace,
    team: [{ person: adwoaSarpong, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Farmers around Techiman lose fresh cassava roots within days of the harvest. Design a line that turns 1,000 kg of roots an hour into dry, high quality flour that keeps for a year.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "new_line",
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
    askedDaysAgo: 0,
  },
  screens: [
    {
      requestId,
      records: [
        {
          by: adwoaSarpong,
          toolId: DESIGN_BASIS,
          values: sampleDesignBasis,
          drawings: [{ field: "flowDiagram", picture: "flour-line-flow" }],
        },
      ],
    },
  ],
  reviews: [{ requestId, limits: [], releasedBy: adwoaSarpong }],
  previews: [
    {
      screen: "Design Basis & BFD (RDP-414)",
      loginAs: adwoaSarpong.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/03C-P3.1`,
      expect:
        "P3.1 Design Basis & BFD, in the menu under Flow, mass and energy. PDB-01 to PDB-06, whose ID, parameter and unit cannot be typed in, with no Add row; OPB-01 and OPB-02; Parameters locked 8 of 8 and Dry solids in 320 kg/hr; UOP-01 to UOP-05 with Unit operations 5, Custom machines 2 and Tagged on the diagram 5 of 5; then the drawing, which opens again with Edit. A raw moisture of 70 shows 300 kg/hr at once, and 100 says Enter 0 or more, and less than 100. OPB-02 on Pending shows 7 of 8. Add row under the other parameters gives OPB-03. Move UOP-03 up changes its place and not its ID. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.",
    },
    {
      screen: "The checks of Flow, mass and energy (RDP-414)",
      loginAs: adwoaSarpong.email,
      path: `/projects/<the id of ${requestId}>/phases/03C`,
      expect:
        'P3 Flow, mass and energy, Open, PG-3, with one screen. CHK-01 Passed with "8 of 8 locked, dry solids in 320 kg/hr", CHK-02 Passed with "5 of 5 tagged, 2 custom", REL-01 on Yes, and nobody signed. OPB-02 on Pending fails CHK-01 with "Not locked: OPB-02.", and UOP-04 on No fails CHK-02 with "Not on the diagram: UOP-04." An empty canvas counts under What is missing. Reset the database afterwards.',
    },
    {
      screen: "Design Basis & BFD, as the supervisor (RDP-414)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03C-P3.1`,
      expect:
        "The same sheet as text, with nothing to type in but a comment, and no Add row, Remove or move button. As student.lead@university.example the address says Page not found.",
    },
  ],
}
