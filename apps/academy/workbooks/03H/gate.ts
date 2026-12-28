import type { Gate } from "@/lib/gate"
import { tagParityChecks, tagParityUses } from "@/lib/tag-parity"
import { hoursLogged } from "@/lib/vault-lock"
import { thesisChecks } from "@/workbooks/thesis-checks"

// The gate PG-8 at the end of P8, which finishes a process project, from the tab PG-8 Gate
// Sign-Off of 03H. Its two answers per row, QA Verified? and Issue Status, are one Yes or
// No here. REL-04 of the sheet, the templates, needs every student's consent and never
// blocks, and REL-05 is the supervisor's own sign-off, so neither is a row.
export const gate: Gate = {
  checks: [...tagParityChecks, hoursLogged, ...thesisChecks],
  releases: [
    {
      id: "REL-01",
      deliverable: "Process package index and tag parity audit",
      owner: "PL",
    },
    {
      id: "REL-02",
      deliverable: "Thesis report, CH-01 to CH-10",
      owner: "PL",
    },
    {
      id: "REL-03",
      deliverable: "Approved work and data of every earlier phase",
      owner: "CA",
    },
  ],
  signsFor: {
    PL: "Tag parity, hours and thesis",
    DE: "Process, equipment and work instructions",
    AN: "Capacity or utilities, hazards and simulation",
  },
  uses: tagParityUses,
}
