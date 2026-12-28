import type { JsonObject } from "@/db/schema"
import { toolIdOf, VAULT_LOCK } from "@/lib/tool-id"
import { EFFORT_ROWS } from "@/workbooks/03H/vault-tables"

import type { SeedPerson, SeedScreens } from "./seed-data"
import type { FeedbackPoint } from "./seed-thesis-review"
import type { CHAPTER_IDS } from "./short-chapters"

// What a new process line has on the screens of its last phase shortly before it closes
// (RDP-453): the hours of the sheet, ten short chapters and the feedback of the defence.

type Logged = [
  estimated: number,
  actual: number,
  rating: string,
  finding: string,
]

// The six rows of the sheet, tab P8.3 of 03H. Its first is about the time before P3, so
// it is that of Project setup.
const effort = new Map<string, Logged>([
  [
    "Project setup",
    [
      10,
      9.5,
      "On Target",
      "3-step Charter & Track B routing completed in 1st sprint.",
    ],
  ],
  [
    "P3",
    [
      19,
      20.5,
      "Slight Over",
      "Wet/dry basis moisture separation avoided 4 hrs rework.",
    ],
  ],
  [
    "P4",
    [
      17,
      16.5,
      "Under Budget",
      "OEM vs AC-PD tagging cleanly isolated 3 custom machines.",
    ],
  ],
  [
    "P5",
    [
      19,
      18,
      "Under Budget",
      "The hazard study flagged 2 missing SIS interlocks before PG-5.",
    ],
  ],
  [
    "P6",
    [
      19,
      19.5,
      "On Target",
      "U-Cell layout & DES calibration converged in 3 runs.",
    ],
  ],
  [
    "P7 and P8",
    [
      17,
      15.5,
      "Under Budget",
      "1:1 tag parity & Doc Builder cut thesis assembly time.",
    ],
  ],
])

// P8.3 of a new line. The rows of P1 and P2 hold nothing, as its route has neither.
export const sampleEffort: JsonObject = {
  hours: EFFORT_ROWS.map(({ phase, short }): JsonObject => {
    const [estimated, actual, rating, finding] = effort.get(short) ?? []

    return {
      phase,
      ...(finding !== undefined && { finding, estimated, actual, rating }),
    }
  }),
}

const chapterId = (id: (typeof CHAPTER_IDS)[number]) => toolIdOf("03H", id)

const section = (heading: string, text: string, approved?: string) => ({
  heading,
  text,
  ...(approved && { approved }),
})

// P8.3 and the ten chapters. Those about approved work each pick a part of it.
export function lineClosingScreens(by: SeedPerson): SeedScreens["records"] {
  const chapter = (
    id: (typeof CHAPTER_IDS)[number],
    pages: number,
    sections: JsonObject[]
  ) => ({ by, toolId: chapterId(id), values: { sections, pages } })

  return [
    { by, toolId: VAULT_LOCK, values: sampleEffort },
    {
      ...chapter("CH-01", 3, [
        section(
          "Abstract",
          "A line that turns fresh cassava into high-quality flour was designed from its flow diagram to its work instructions."
        ),
      ]),
      drawings: [
        { field: "cover", picture: "flour-line-layout" },
        { field: "secondPicture", picture: "flour-line-flow" },
      ],
    },
    chapter("CH-02", 5, [
      section(
        "The problem and the design basis",
        "Fresh roots spoil within two days of the harvest. The design basis sets what the line takes in, and what it must give.",
        "03C-P3.1:designBasis"
      ),
    ]),
    chapter("CH-03", 9, [
      section(
        "Mass balance",
        "Every stream of the flow diagram was balanced, and the whole plant closes within the limit.",
        "03C-P3.2:streams"
      ),
    ]),
    chapter("CH-04", 10, [
      section(
        "Equipment schedule",
        "Most machines can be bought. The peeler, the press and the dryer column are custom machines, each for a design project of its own.",
        "03D-P4.1:equipment"
      ),
    ]),
    chapter("CH-05", 11, [
      section(
        "Hazard study",
        "Each deviation has its causes, its safeguards and the risk that is left after them.",
        "03E-P5.3:hazards"
      ),
    ]),
    chapter("CH-06", 9, [
      section(
        "Calibration of the simulation",
        "The model was compared with the baseline before a scenario was run on it.",
        "03F-P6.3:calibration"
      ),
    ]),
    chapter("CH-07", 8, [
      section(
        "Work instructions",
        "Each instruction names its machine, its owner and the training it needs.",
        "03G-P7.1:sops"
      ),
    ]),
    chapter("CH-08", 5, [
      section(
        "Conclusions and next steps",
        "The line meets its target throughput. The two custom machines that wait should be designed before the building starts."
      ),
    ]),
    chapter("CH-09", 2, [
      section(
        "Main sources",
        "Couper on equipment sizing, Duncan on standard work, IEC 61882 on hazard studies and ISA-5.1 on instrument tags."
      ),
    ]),
    chapter("CH-10", 16, [
      section(
        "Stream tables, datasheets and tag audit",
        "The full tables stay with the project. The audit found every tag in each drawing, list and instruction."
      ),
    ]),
  ]
}

// The four points of the sheet, tab P8.2 of 03H. The first two are closed.
export const lineFeedback: readonly FeedbackPoint[] = [
  {
    saidBy: "supervisor",
    comment:
      "Confirm +15% wet-season feedstock margin carried into Flash Dryer & Boiler sizing.",
    chapters: [chapterId("CH-03"), chapterId("CH-04")],
    owners: ["DE"],
    logged: 5,
    answered: {
      text: "Verified 1,150 kg/hr basis in EQ-07 datasheet and in the power balance.",
      daysAgo: 4,
    },
    closed: 3,
  },
  {
    saidBy: "supervisor",
    comment:
      "Verify custom Peeler (EQ-02) & Press (EQ-05) explicitly routed to AC-PD.",
    chapters: [chapterId("CH-04")],
    owners: ["DE"],
    logged: 5,
    answered: {
      text: "Tagged Custom (Route to AC-PD) on P4.1 & noted in Ch. 3.",
      daysAgo: 4,
    },
    closed: 3,
  },
  {
    saidBy: "panel",
    comment:
      "Include PLC 20%+ spare I/O calculation and LOTO isolation points in Appendix.",
    chapters: [chapterId("CH-05"), chapterId("CH-10")],
    owners: ["AN"],
    logged: 3,
    answered: {
      text: "Linked the I/O table of P5 & the SAF-01..06 LOTO table of P7.",
      daysAgo: 1,
    },
  },
  {
    saidBy: "panel",
    comment: "Show DES 2.39% calibration error vs. baseline in Ch. 5 chart.",
    chapters: [chapterId("CH-06")],
    owners: ["AN"],
    logged: 3,
  },
]
