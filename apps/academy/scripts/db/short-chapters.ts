import type { JsonObject } from "@/db/schema"
import { toolIdOf } from "@/lib/tool-id"

import type { SeedPerson, SeedScreens } from "./seed-data"

export const CHAPTER_IDS = [
  "CH-01",
  "CH-02",
  "CH-03",
  "CH-04",
  "CH-05",
  "CH-06",
  "CH-07",
  "CH-08",
  "CH-09",
  "CH-10",
] as const

// Ten short chapters so P7 can pass T-1 and T-2. CH-03 to CH-08 each pick approved work.
export function shortChapters(
  by: SeedPerson,
  machine: string
): SeedScreens["records"] {
  const chapter = (id: (typeof CHAPTER_IDS)[number], values: JsonObject) => ({
    by,
    toolId: toolIdOf("02G", id),
    values,
  })

  return [
    chapter("CH-01", {
      sections: [
        {
          heading: "Project overview",
          text: `${machine} — final-year mechanical engineering capstone thesis at KNUST.`,
        },
      ],
      pages: 2,
    }),
    chapter("CH-02", {
      sections: [
        {
          heading: "Abstract",
          text: `Small processors grate cassava by hand or with unguarded drums. This project designed and verified ${machine.toLowerCase()} for safe, single-operator throughput.`,
        },
      ],
      pages: 2,
    }),
    chapter("CH-03", {
      sections: [
        {
          heading: "Master specification",
          text: "The design brief and master specification set measurable targets for throughput, safety guarding and washdown.",
          approved: "02A-P1.6:specifications",
        },
        {
          heading: "System boundary",
          text: "The system boundary runs from root feed at the hopper to grated pulp discharge.",
          approved: "02A-P1.1:contextDiagram",
        },
      ],
      pages: 6,
    }),
    chapter("CH-04", {
      sections: [
        {
          heading: "Concept selection",
          text: "Both the Believe score and the weighted Pugh matrix selected the enclosed drum concept.",
          approved: "02B-P4.3:pugh",
        },
      ],
      pages: 6,
    }),
    chapter("CH-05", {
      sections: [
        {
          heading: "Embodiment and calculations",
          text: "Shaft torque, bearing life and guard clearance calculations meet the required safety factors.",
          approved: "02C-P5a.3-4:calculations",
        },
      ],
      pages: 5,
    }),
    chapter("CH-06", {
      sections: [
        {
          heading: "FEA verification",
          text: "Mesh-converged frame and shaft analyses confirm peak stress stays below allowable yield.",
          approved: "02D-P4.3:results",
        },
      ],
      pages: 5,
    }),
    chapter("CH-07", {
      sections: [
        {
          heading: "CAD tree and parts list",
          text: "The assembly tree, costed bill of materials and 2D drawing pack stay within the budget and mass limits.",
          approved: "02E-P6.1:parts",
        },
      ],
      pages: 5,
    }),
    chapter("CH-08", {
      sections: [
        {
          heading: "Prototype build and tests",
          text: "The fabricated unit passed safety checks, throughput runs and washdown inspection.",
          approved: "02F-P6.3:tests",
        },
      ],
      pages: 5,
    }),
    chapter("CH-09", {
      sections: [
        {
          heading: "Conclusions and next steps",
          text: "Every specification target was met within budget. Field durability over one harvest season is recommended next.",
        },
      ],
      pages: 3,
    }),
    chapter("CH-10", {
      sections: [
        {
          heading: "References and appendix",
          text: "Applicable ISO safety and engineering drawing standards and raw test logs are archived in the project records.",
        },
      ],
      pages: 3,
    }),
  ]
}
