import { ACCEPT, REQUEST_REVISIONS } from "@/lib/acceptance-form"

import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Drafting and detailing opens once P6.2, Workbook 5's last tool, is
// locked. Tier 3 projects skip it. D6.5.1, the EDDMS project hub, opens with
// it, then D6.5.2a, the standard parts, D6.5.2, the master model
// decomposition, D6.5.3, the drafting tracker, and D6.5.4, the final QA
// the HE approves, each once the one before locks. The D6.5.x tools,
// the sheet's "workbook 6a", sit in the Drafting folder of the side tree.
// The client review, the sheet's "workbook 6b", sits in the Client feedback
// folder and runs in rounds: D6.1, the package sent to the client, opens
// round 1 once D6.5.4 locks, then D6.2, the presentation invite, once the
// round's D6.1 locks, and D6.3, the presentation's minutes, once the round's
// D6.2 locks, D6.4, the client's feedback form, once the round's D6.3
// locks, D6.5, the PM's revision log, once the round's D6.4 locks,
// D6.6, the PM's scope assessment, once the round's D6.5 locks, D6.7,
// the PM's revision tickets, once the round's D6.6 locks, D6.8, the
// AE's revised package, once the round's D6.7 locks, and D6.9, the LD's QA
// sign-off, once the round's D6.8 locks; a Fail there sends D6.8 back
// (D6.9's `sendsBackTo`), and D6.9 reopens once D6.8 locks again; then
// D6.10, the HE's acceptance form, once the round's D6.9 locks. A D6.10
// locked with the client asking for further revisions starts the next
// round at D6.1 (`again`); one the client signs ends the rounds. D6.11,
// the PM's closure notice, opens once, after the D6.10 of the round the
// client accepted, and closes the workbook.
export const wb06: WorkbookMap = {
  workbook: "wb06",
  opens: { after: { all: ["P6.2"] }, tracks: ["Tier_1"] },
  folders: [
    { id: "drafting", label: "Drafting" },
    { id: "client-feedback", label: "Client feedback" },
  ],
  tools: [
    { tool: "D6.5.1", folder: "drafting" },
    { tool: "D6.5.2a", after: { all: ["D6.5.1"] }, folder: "drafting" },
    { tool: "D6.5.2", after: { all: ["D6.5.2a"] }, folder: "drafting" },
    { tool: "D6.5.3", after: { all: ["D6.5.2"] }, folder: "drafting" },
    { tool: "D6.5.4", after: { all: ["D6.5.3"] }, folder: "drafting" },
    {
      tool: "D6.1",
      after: { all: ["D6.5.4"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.2",
      after: { all: ["D6.1"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.3",
      after: { all: ["D6.2"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.4",
      after: { all: ["D6.3"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.5",
      after: { all: ["D6.4"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.6",
      after: { all: ["D6.5"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.7",
      after: { all: ["D6.6"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.8",
      after: { all: ["D6.7"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.9",
      after: { all: ["D6.8"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.10",
      after: { all: ["D6.9"] },
      repeats: true,
      folder: "client-feedback",
    },
    {
      tool: "D6.11",
      after: { all: ["D6.10"] },
      when: {
        tool: "D6.10",
        field: "decision",
        oneOf: [ACCEPT],
        note: "This tool opens once the client accepts the design on D6.10.",
      },
      folder: "client-feedback",
    },
  ],
  cycles: {
    openEnded: true,
    again: {
      tool: "D6.10",
      field: "decision",
      oneOf: [REQUEST_REVISIONS],
    },
    named: "Round",
  },
}
