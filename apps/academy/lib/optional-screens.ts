import { slideScreens } from "@/lib/tool-id"

// The screens a team may leave empty, of any workbook. A phase never waits for one: it is
// not checked, signed, submitted or approved, and the page Work does not list it. It is
// written while its phase is open, as every screen.
const optional: ReadonlySet<string> = new Set(slideScreens)

export const isOptionalScreen = (toolId: string) => optional.has(toolId)
