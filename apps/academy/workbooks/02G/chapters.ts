import type { Chapter } from "@/workbooks/thesis-chapter"

// The thesis of product design, from the tab P7.2 of 02G, without the numbers of its
// sample project. The ten are fixed: nobody adds or renames one.
export const chapters: readonly Chapter[] = [
  {
    id: "CH-01",
    name: "Title Sheet & Sign-Off",
    mustHold: "A cover picture and what the project is",
    from: [],
    owners: ["PL"],
    kind: "front",
    hasCover: true,
    secondPicture: {
      label: "Photo of the prototype as built",
      caption: "Prototype as built",
      coverCaption: "Product",
    },
  },
  {
    id: "CH-02",
    name: "Abstract",
    mustHold: "The problem, the key results and the main numbers",
    from: [],
    owners: ["PL"],
    kind: "front",
    hasDraft: true,
  },
  {
    id: "CH-03",
    name: "Purpose & Master Design Spec",
    mustHold:
      "Design brief, life phases, stakeholders and master specification",
    from: ["02A"],
    owners: ["PL", "DE"],
    kind: "numbered",
    hasDraft: true,
  },
  {
    id: "CH-04",
    name: "Concept Synthesis & Selection",
    mustHold:
      "Transformation process, function structure, morphological matrix, Believe and Pugh results",
    from: ["02B"],
    owners: ["DE"],
    kind: "numbered",
    hasDraft: true,
  },
  {
    id: "CH-05",
    name: "Embodiment & Math Models",
    mustHold:
      "Requirements, constructional groups, governing equations and layout",
    from: ["02C"],
    owners: ["DE", "AN"],
    kind: "numbered",
    hasDraft: true,
  },
  {
    id: "CH-06",
    name: "FEA Simulation & ASME V&V 10",
    mustHold:
      "Boundary conditions, mesh convergence, comparison with hand calculations and hotspots",
    from: ["02D"],
    owners: ["AN"],
    kind: "numbered",
    hasDraft: true,
  },
  {
    id: "CH-07",
    name: "CAD Tree, Master BOM & 2D Pack",
    mustHold: "Assembly tree, costed parts list and drawings",
    from: ["02E"],
    owners: ["CA"],
    kind: "numbered",
    hasDraft: true,
  },
  {
    id: "CH-08",
    name: "Prototype Build & Test Results",
    mustHold:
      "Build record, safety checks, tests against the specification and closed changes",
    from: ["02F"],
    owners: ["TE"],
    kind: "numbered",
    hasDraft: true,
  },
  {
    id: "CH-09",
    name: "Conclusions & Recommendations",
    mustHold:
      "How far the specification is met, limitations, cost and next steps",
    from: [],
    owners: ["PL"],
    kind: "numbered",
    hasDraft: true,
    marks: ["L"],
  },
  {
    id: "CH-10",
    name: "Appendix: Drawings, Calcs & Refs",
    mustHold: "Drawings, standards, references and raw test logs",
    from: [],
    owners: ["CA"],
    kind: "appendix",
    marks: ["R", "F"],
  },
]
