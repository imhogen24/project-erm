import type { Gate } from "@/lib/gate"
import { parityChecks, parityUses } from "@/lib/parity-index"
import { everyPhaseLogged, lockUses } from "@/lib/portfolio-lock"
import { thesisChecks } from "@/workbooks/thesis-checks"

// The gate AG-7 at the end of P7, which finishes the project, from the tab AG-7 Gate
// Sign-Off of 02G. Its two answers per row, QA Verified? and Issue Status, are one Yes or
// No here.
export const gate: Gate = {
  checks: [...parityChecks, everyPhaseLogged, ...thesisChecks],
  releases: [
    {
      id: "REL-01",
      deliverable: "Approved technical data package, P1 to P6",
      owner: "PL",
    },
    {
      id: "REL-02",
      deliverable: "Thesis report, CH-01 to CH-10",
      owner: "PL",
    },
    { id: "REL-03", deliverable: "Final defence slides", owner: "PL / DE" },
    {
      id: "REL-04",
      deliverable: "Rev B 3D CAD, STEP and DXF files, and costed parts list",
      owner: "CA",
    },
    {
      id: "REL-05",
      deliverable: "Hours log, and portfolio ready to be made",
      owner: "PL",
    },
  ],
  signsFor: {
    PL: "Approved work of P1 to P6, and the thesis",
    // DE or TE: any one of them signs the row.
    DE: "Rev B prototype, its tests and change orders",
    CA: "Assembly tree, parts list and drawings",
  },
  uses: [...parityUses, ...lockUses],
}
