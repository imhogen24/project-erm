// Tools whose ID changed after links to them went out, each with its new
// ID. Workbook 5's sheet renumbered its tabs from CATK to P, and CATK1.6's
// specifications became P1.6. An old link in an email or a notification
// opens the tool under its new ID.
const renamedTools = new Map([
  ["CATK1.1", "P1.1"],
  ["CATK1.2", "P1.2"],
  ["CATK1.3", "P1.3"],
  ["CATK1.4", "P1.4"],
  ["CATK1.5", "P1.5"],
  ["CATK1.6", "P1.6"],
  ["CATK1.7", "P2.2"],
  ["CATK2.1", "P3a.1"],
  ["CATK2.2", "P3a.2"],
])

export function renamedTool(toolId: string) {
  return renamedTools.get(toolId)
}
