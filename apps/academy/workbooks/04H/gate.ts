import type { Gate } from "@/lib/gate"
import { researchParityChecks, researchParityUses } from "@/lib/research-parity"
import { researchVaultChecks, researchVaultUses } from "@/lib/research-vault"
import { thesisChecks } from "@/workbooks/thesis-checks"

// The gate RG-8 at the end of P8, which finishes a research project, from the tab RG-8
// Gate Sign-Off of 04H. Its two answers per row, QA Verified? and Status, are one Yes or
// No here. The sheet's fourth deliverable, the locked project with its portfolio, comes
// from the final approval itself and is no row.
export const gate: Gate = {
  checks: [...researchParityChecks, ...researchVaultChecks, ...thesisChecks],
  releases: [
    {
      id: "REL-01",
      deliverable: "Research package index and cross-phase audit",
      owner: "PL",
    },
    {
      id: "REL-02",
      deliverable: "Thesis report, CH-01 to CH-10",
      owner: "PL",
    },
    {
      id: "REL-03",
      deliverable: "Limits confirmed and defence feedback closed",
      owner: "PL",
    },
    {
      id: "REL-04",
      deliverable: "Hours log and handoffs",
      owner: "DE",
    },
  ],
  signsFor: {
    PL: "Index, thesis and limits",
    DE: "Research questions, literature, proof of concept and handoffs",
    // TE or AN: any one of them signs the row.
    TE: "Calibration, comparison, feasibility and experiments",
  },
  uses: [...researchParityUses, ...researchVaultUses],
}
