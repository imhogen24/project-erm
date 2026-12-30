import { defineApp, type AppDefinition } from "../app/app-definition"
import { defineRecordHooks } from "../records/hooks"

// A small app for the engine's own tests, so they run without any real app:
// two roles, one track and one workbook.
export const testApp = {
  roles: ["Writer", "Approver", "Visitor"],
  roleTitles: new Map([
    ["Writer", "Writer"],
    ["Approver", "Approver"],
  ]),
  clientRole: "Visitor",
  tracks: ["Standard"],
  tierOf: { Standard: "standard" },
  workbooks: ["book1"],
  sequences: { invoice: { prefix: "INV", digits: 3 } },
  requestColumns: { Standard: ["name", "email"] },
  currency: "USD",
  storages: () => ({}),
  newFileStorage: "store",
  access: {
    matrix: {
      F1: { Writer: "RW", Approver: "RO" },
      F2: { Writer: "RO", Approver: "RA" },
    },
    extraApprovers: new Map(),
    extraWriters: new Map([["F2", ["Approver"]]]),
    extraChangeRequesters: new Map([["F1", ["Approver"]]]),
    everyProjectRoles: [],
    changeDeciders: ["Approver"],
    admin: "Approver",
    statusSetter: "Approver",
  },
  // F2 opens once F1 is locked.
  workflowMaps: [
    {
      workbook: "book1",
      tools: [{ tool: "F1" }, { tool: "F2", after: { all: ["F1"] } }],
    },
  ],
} satisfies AppDefinition

defineApp(testApp)

// The test app holds none of its tools back.
defineRecordHooks({})
