import {
  DESIGN_BASIS,
  ENERGY_BALANCE,
  MASS_BALANCE,
  MEB_SUMMARY,
} from "@/lib/tool-id"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { sampleDesignBasis } from "../seed-design-basis"
import { sampleEnergyBalance, sampleMebSummary } from "../seed-energy-balance"
import { sampleMassBalance } from "../seed-mass-balance"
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
        {
          by: adwoaSarpong,
          toolId: MASS_BALANCE,
          values: sampleMassBalance,
        },
        {
          by: adwoaSarpong,
          toolId: ENERGY_BALANCE,
          values: sampleEnergyBalance,
        },
        {
          by: adwoaSarpong,
          toolId: MEB_SUMMARY,
          values: sampleMebSummary,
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
        'P3 Flow, mass and energy, Open, PG-3, with one screen. CHK-01 Passed with "8 of 8 locked, dry solids in 320 kg/hr", CHK-02 Passed with "5 of 5 tagged, 2 custom", REL-01 on Checked, and nobody signed. OPB-02 on Pending fails CHK-01 with "Not locked: OPB-02.", and UOP-04 on No fails CHK-02 with "Not on the diagram: UOP-04." An empty canvas counts under What is missing. Reset the database afterwards.',
    },
    {
      screen: "Design Basis & BFD, as the supervisor (RDP-414)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03C-P3.1`,
      expect:
        "The same sheet as text, with nothing to type in but a comment, and no Add row, Remove or move button. As student.lead@university.example the address says Page not found.",
    },
    {
      screen: "Mass Balance Streams (RDP-415)",
      loginAs: adwoaSarpong.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/03C-P3.2`,
      expect:
        'P3.2 Mass Balance Streams, in the menu right after Design Basis & BFD. S-01 to S-11: From Unit reads "-" on Plant IN rows and To Unit reads "-" on Plant OUT rows; S-02 shows 100.0% WB and "-" DB; Overall plant mass conservation has Dry solids 320, Water 2,180 and Total mass 2,500 all Closed at 0.000% (limit 0.5%); Unit-by-unit boundary mass closure lists UOP-01 to UOP-05 all Closed; Totals read Units closed 5 of 5, Largest unit error 0.000% and Largest plant error 0.000%. Changing S-07 Water to 45 turns UOP-05 red (Unbalanced, 4.068% water error) while the plant stays Closed. Setting S-10 to 250 solids and 246 water turns UOP-04 and UOP-05 red while every total error stays 0.000%. The phase page shows CHK-01 to CHK-04 Passed and REL-01 and REL-02 on Checked. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen:
        "Mass Balance Streams and closure limit, as the supervisor (RDP-415)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03C-P3.2`,
      expect:
        'The same sheet as text, with nothing to type in and choice lists that do not open. On Limits (/projects/<the id of IGA-2026-414>/limits), Balance closure limit starts on 0.5%, refuses 6 with "Enter a number from 0.1 to 5.", and takes 5 (which closes UOP-05 when S-07 Water is 45). Reset the database afterwards.',
    },
    {
      screen: "Energy & Sensitivity (RDP-416)",
      loginAs: adwoaSarpong.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/03C-P3.3`,
      expect:
        "P3.3 Energy & Sensitivity, in the menu right after Mass Balance Streams. UOP-01 to UOP-05 follow P3.1 with no Add row or Remove; totals read Electricity in 36.5 kW, Heat in 152 kW, Total energy in 188.5 kW, Useful duty 164.2 kW, Losses 24.3 kW, Plant energy error 0.000%, Units closed 5 of 5 and Least heat to evaporate the water 125.8 kW; Turn-down load is 65; Seasonal factors has Peak Wet-Season and Turn-Down Minimum; Seasonal feedstock sensitivity shows SEN-01 (1,000), SEN-02 (1,150, 244.732, 185.44, 41.975, 298.354) and SEN-03 (650, 120.36, 94.24, 27.375, 200.872). Changing UOP-05 loss to 22 shows 1.254% and Unbalanced at once and fails CHK-05; useful 145.5 with loss 14 stays Closed and fails CHK-06 naming 15.2 kW; electrical peak factor 1.1 shows 40.15 and fails CHK-07. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.",
    },
    {
      screen: "MEB Summary & Parity and PG-3 approval (RDP-416)",
      loginAs: adwoaSarpong.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/03C-P3.4`,
      expect:
        "P3.4 MEB Summary & Parity, last under Flow, mass and energy. Six read-only summary rows MEB-01 to MEB-06 all Passed, Unit operation mass input vs. output for UOP-01 to UOP-05, the chart Mass in against mass out with two bars per unit (and in Export PDF), and only Notes for equipment sizing editable. On /projects/<the id of IGA-2026-414>/phases/03C, CHK-01 to CHK-07 pass, REL-01 to REL-04 are Checked, and Adwoa can sign PL, DE and AN and Submit for review. As supervisor.cl3@university.example, Limits shows Balance closure limit (0.5%) and Seasonal margin (15%, refusing 0 and 120, changing peak feed to 1,200 at 20%), and approving P3 locks it and opens P4. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.",
    },
  ],
}
