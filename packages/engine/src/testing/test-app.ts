import { defineApp, type AppDefinition } from "../app/app-definition"

// A small app for the engine's own tests, so they run without any real app:
// two roles, one track and one workbook.
export const testApp = {
  roles: ["Writer", "Approver"],
  tracks: ["Standard"],
  tierOf: { Standard: "standard" },
  workbooks: ["book1"],
  sequences: { invoice: { prefix: "INV", digits: 3 } },
  requestColumns: { Standard: ["name", "email"] },
} satisfies AppDefinition

defineApp(testApp)
