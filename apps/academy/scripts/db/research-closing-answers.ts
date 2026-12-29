import type { JsonObject } from "@/db/schema"
import { AT_LEAST } from "@/lib/spec-lists"
import { RESEARCH_VAULT, toolIdOf } from "@/lib/tool-id"
import {
  HOURS_ROWS,
  LATER_WORK,
  LIMITS,
  NEW_LINE,
  OTHER,
  PENDING,
  PRODUCT,
  RAW_FEED_RATE,
  YES,
} from "@/workbooks/04H/vault-tables"

import type { SeedPerson, SeedScreens } from "./seed-data"
import type { FeedbackPoint } from "./seed-thesis-review"
import type { CHAPTER_IDS } from "./short-chapters"

// What the first sample of 04H holds in its last phase, from the tabs P8.2 and P8.3 of the
// sheet.

type Logged = [
  estimated: number,
  actual: number,
  lesson: string,
  improvement: string,
]

// P1 to P7.
const hours: Logged[] = [
  [
    12,
    11,
    "Asking for the symptom before the solution kept us from choosing a sensor too early",
    "Keep the bias check before the literature review and the comparison",
  ],
  [
    14,
    15.5,
    "Calibration check caught the drifted anemometer early",
    "Upload the calibration certificate 48 h before the field run",
  ],
  [
    16,
    15,
    "Removing duplicates cut 134 raw hits cleanly to 8 core papers",
    "Use the same search strings in Scopus and Google Scholar",
  ],
  [
    14,
    13.5,
    "Runs with weights 10% higher and lower showed that the hybrid stays first when diesel gets cheaper",
    "Keep the stress test with four sets of weights",
  ],
  [
    15,
    16,
    "Splitting the dryer into subsystems showed the risks of gasifier tar and of feeding wet mash",
    "Send every readiness gap below 4 straight to the tests or the rig",
  ],
  [
    24,
    26.5,
    "Eight runs and the center points gave 3.85 MJ/kg with an uncertainty of 2.53%",
    "Book the halogen moisture analyzer before the test plan is approved",
  ],
  [
    30,
    31,
    "The PTFE auger liner and the cyclone solved the bridging and kept tar below 50 mg/Nm3",
    "Put 15% for workshop changes in the parts list of the rig",
  ],
]

export const sampleResearchHours: JsonObject[] = HOURS_ROWS.map(
  ({ phase }, index) => {
    const [estimated, actual, lesson, improvement] = hours[index]!

    return { phase, lesson, improvement, estimated, actual }
  }
)

const handoffs: JsonObject[] = [
  {
    name: "Sanitary Auger and Heat Exchanger",
    becomes: PRODUCT,
    scope: "Food-grade SS316L auger and heat exchanger for 1,000 kg/hr",
    shown: "The rig dried mash to 11.5 to 12.2% moisture at 35 kg/hr",
    open: "Sanitary industrial auger that does not bridge at full size",
    buildsOn: "GAP-F02, EVL-04",
    priority: "High",
    owner: "DE",
  },
  {
    name: "Flash-Drying Line for 1,000 kg/hr",
    becomes: NEW_LINE,
    scope:
      "Flow diagram, mass and energy balance of a line that dries 1,000 kg of mash an hour",
    shown:
      "Drying at 140 °C took 3.85 MJ for each kg of water and reached 12% moisture",
    open: "How long the mash must stay in a column of full size",
    buildsOn: "EVL-01, EVL-02, EXP-01",
    priority: "High",
    owner: "PL",
  },
  {
    name: "Maintenance and Thermal Safety Manual",
    becomes: LATER_WORK,
    scope: "How to clean out tar, and how to work safely beside hot ducts",
    shown: "The gasifier kept tar below the limit in every trial",
    open: "What is left in the ducts after 500 hours between two cleanings",
    buildsOn: "EVL-03",
    priority: "Medium",
    owner: "TE",
  },
]

const designTargets: JsonObject[] = [
  {
    for: "HND-01",
    property: "Pr1 Function",
    parameter: "Throughput",
    priority: "F",
    comparison: AT_LEAST,
    target: 1000,
    unit: "kg/hr",
  },
  {
    for: "HND-01",
    property: "Pr5 Safety/Reg",
    parameter: "Factor of safety",
    priority: "F",
    comparison: AT_LEAST,
    target: 2,
    unit: "ratio",
  },
]

const line = (
  parameter: string,
  value: number,
  shownBy: string,
  own: JsonObject = {}
) => ({ for: "HND-02", parameter, value, shownBy, ...own })

const lineBasis: JsonObject[] = [
  line(RAW_FEED_RATE, 1000, "What the cooperative asked for, P1.1"),
  line("Raw Feed Moisture Content", 42, "Field readings, P2.4"),
  line("Target Product Moisture", 12, "Best run of the experiments, P6.3"),
  line(OTHER, 140, "Best run of the experiments, P6.3", {
    name: "Drying Air Temperature",
    unit: "°C",
  }),
  line(OTHER, 3.85, "Best run of the experiments, P6.3", {
    name: "Specific Energy Consumption",
    unit: "MJ/kg",
  }),
]

// The third limit still waits for the team.
export const sampleResearchVault: JsonObject = {
  limits: LIMITS.map((row) => ({
    ...row,
    confirmed: row.id === "ACK-03" ? PENDING : YES,
  })),
  hours: sampleResearchHours,
  handoffs,
  designTargets,
  lineBasis,
}

type ChapterId = (typeof CHAPTER_IDS)[number]

const chapterId = (id: ChapterId) => toolIdOf("04H", id)

// P8.3 and the ten chapters. Those about approved work each pick a part of it.
export function researchClosingScreens(by: SeedPerson): SeedScreens["records"] {
  const chapter = (
    id: ChapterId,
    pages: number,
    heading: string,
    text: string,
    approved?: string
  ) => ({
    by,
    toolId: chapterId(id),
    values: {
      sections: [{ heading, text, ...(approved && { approved }) }],
      pages,
    },
  })

  return [
    { by, toolId: RESEARCH_VAULT, values: sampleResearchVault },
    {
      ...chapter(
        "CH-01",
        4,
        "Abstract",
        "Solar heat and a biomass gasifier together dried cassava mash to flour of 12% moisture on a bench rig. The work shows that the idea can work, and stops before a detailed design."
      ),
      drawings: [
        { field: "cover", picture: "bench-dryer-schematic" },
        { field: "secondPicture", picture: "bench-dryer-inspection" },
      ],
    },
    chapter(
      "CH-02",
      6,
      "Research questions",
      "Each question leads back to a problem that the processors of the cooperative described.",
      "04A-P1.3:questions"
    ),
    chapter(
      "CH-03",
      6,
      "Field readings",
      "Mash and air were measured where the drying is done today, with calibrated instruments.",
      "04B-P2.4:readings"
    ),
    chapter(
      "CH-04",
      12,
      "What the literature shows",
      "Eight papers and four earlier inventions were left after the screening. None joins the two sources of heat at this size.",
      "04C-P3.3:evidence"
    ),
    chapter(
      "CH-05",
      8,
      "Options compared",
      "Every option was scored on the same criteria. The hybrid came first, also with other weights.",
      "04D-P4.2:alternatives"
    ),
    chapter(
      "CH-06",
      8,
      "Gaps in readiness",
      "The gasifier and the feeder were the least proven parts, so they went to the tests and the rig.",
      "04E-P5.2:gaps"
    ),
    chapter(
      "CH-07",
      10,
      "Hypotheses",
      "Each hypothesis names what was changed, what was measured and when it holds.",
      "04F-P6.1:hypotheses"
    ),
    chapter(
      "CH-08",
      10,
      "Trials on the rig",
      "Six trials ran the rig from a cold start to a cloud passing over the collector.",
      "04G-P7.4:trials"
    ),
    chapter(
      "CH-09",
      5,
      "Conclusions and next steps",
      "The idea holds at 35 kg/hr. A sanitary auger and a line for 1,000 kg/hr should be designed next."
    ),
    chapter(
      "CH-10",
      3,
      "Main sources and raw logs",
      "ISO/IEC 17025 on uncertainty and ISO 10012 on instruments. The calibration certificates and the raw logs stay with the project."
    ),
  ]
}

// The three points of the sheet, tab P8.2. The first two are closed.
export const researchFeedback: readonly FeedbackPoint[] = [
  {
    saidBy: "supervisor",
    comment:
      "Confirm 2.53% combined moisture uncertainty covers Type-A & Type-B.",
    chapters: [chapterId("CH-07")],
    owners: ["TE"],
    logged: 5,
    answered: {
      text: "Verified the uncertainty budget in P6.2, and said so in CH-07.",
      daysAgo: 4,
    },
    closed: 3,
  },
  {
    saidBy: "panel",
    comment:
      "Clarify 1,000 kg/hr commercial scale-up residence time assumption.",
    chapters: [chapterId("CH-09")],
    owners: ["DE"],
    logged: 5,
    answered: {
      text: "Flagged in EVL-02, and handed on with the line in HND-02.",
      daysAgo: 4,
    },
    closed: 3,
  },
  {
    saidBy: "supervisor",
    comment: "Include sensory/gravimetric tar log (<50 mg/Nm3) in Appendix.",
    chapters: [chapterId("CH-10")],
    owners: ["TE"],
    logged: 3,
    answered: {
      text: "Linked the tar logs of TRL-05 and TRL-06 in CH-10.",
      daysAgo: 1,
    },
  },
]
