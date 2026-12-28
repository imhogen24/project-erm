import { type PhaseWorkbook, type SigningRole } from "@/lib/phase-signers"
import { allChapters } from "@/lib/thesis"
import { shownToolId } from "@/lib/tool-id"

type Leaders = readonly [SigningRole, ...SigningRole[]]

// Who leads each screen, by the workbook and the number of the screen. It is who leads,
// not who may write: any student works on any screen. A screen may be missing here:
// nobody in particular leads it. The chapters of the thesis have their owners in their
// own list (workbooks/02G/chapters.ts and the two beside it).
export const leadingRoles: Partial<
  Record<PhaseWorkbook, Readonly<Record<string, Leaders>>>
> = {
  "02A": {
    "P1.1": ["PL", "DE"],
    "P1.2": ["DE"],
    "P1.3": ["DE"],
    "P1.4": ["DE", "AN"],
    "P1.5": ["AN"],
    "P1.6": ["PL", "DE"],
    "P2.1": ["PL"],
    "P2.2": ["PL"],
  },
  "02B": {
    P3a: ["PL", "DE"],
    P3b: ["DE"],
    "P4.1": ["DE", "AN"],
    "P4.2": ["DE", "CA"],
    "P4.3": ["DE", "AN"],
    "P4.4-4.5": ["DE", "CA"],
  },
  "02C": {
    "P5a.1-2": ["DE"],
    "P5a.3-4": ["AN"],
    "P5a.5": ["DE"],
    "P5b.1-2": ["CA"],
    "S02.3.3": ["CA"],
  },
  "02D": { "P4.1": ["AN"], "P4.2": ["AN"], "P4.3": ["AN", "DE"] },
  "02E": { "P6.1": ["CA", "DE"], "P6.2": ["CA"], "P6.3": ["CA"] },
  "02F": { "P6.1": ["TE"], "P6.2": ["TE", "PL"], "P6.3": ["TE", "DE"] },
  "02G": { "P7.1": ["PL"], "P7.3": ["PL", "CA"] },
  "03A": {
    "P1.1": ["PL", "DE"],
    "P1.2": ["DE"],
    "P1.3": ["DE", "AN"],
    "P1.4": ["PL", "DE"],
  },
  "03B": {
    "P2.1": ["AN"],
    "P2.2": ["AN"],
    "P2.3": ["AN"],
    "P2.4": ["PL", "AN"],
  },
  "03C": {
    "P3.1": ["DE"],
    "P3.2": ["DE", "AN"],
    "P3.3": ["AN"],
    "P3.4": ["DE", "PL"],
  },
  "03D": {
    "P4.1": ["DE"],
    "P4.2": ["DE"],
    "P4.3": ["AN"],
    "P4.4": ["AN", "DE"],
  },
  "03E": { "P5.1": ["CA"], "P5.2": ["CA"], "P5.3": ["AN"], "P5.4": ["AN"] },
  "03F": { "P6.1": ["CA"], "P6.2": ["CA"], "P6.3": ["AN"] },
  "03G": { "P7.1": ["DE"], "P7.2": ["DE", "TE"], "P7.3": ["TE", "PL"] },
  "03H": { "P8.1": ["PL"], "P8.3": ["PL"] },
  "04A": {
    "P1.1": ["PL", "DE"],
    "P1.2": ["PL", "DE"],
    "P1.3": ["DE", "AN"],
    "P1.4": ["PL", "DE"],
  },
  "04B": {
    "P2.1": ["DE", "AN"],
    "P2.2": ["DE", "AN"],
    "P2.3": ["TE"],
    "P2.4": ["TE", "AN"],
    "P2.5": ["AN", "PL"],
  },
  "04C": { "P3.1": ["DE"], "P3.2": ["DE"], "P3.3": ["DE"], "P3.4": ["DE"] },
  "04D": { "P4.1": ["DE"], "P4.2": ["DE"], "P4.3": ["AN"], "P4.4": ["AN"] },
  "04E": { "P5.1": ["DE"], "P5.2": ["DE"], "P5.3": ["AN"], "P5.4": ["AN"] },
  "04F": { "P6.1": ["DE"], "P6.2": ["TE"], "P6.3": ["TE"], "P6.4": ["TE"] },
  "04G": { "P7.1": ["DE"], "P7.2": ["DE"], "P7.3": ["TE"], "P7.4": ["TE"] },
  "04H": { "P8.1": ["PL"], "P8.3": ["PL"] },
}

// The roles that lead a screen or own a chapter, none when nobody in particular does.
export const leadersOf = (
  workbook: PhaseWorkbook,
  toolId: string
): readonly SigningRole[] =>
  allChapters.find((chapter) => chapter.toolId === toolId)?.owners ??
  leadingRoles[workbook]?.[shownToolId(toolId)] ??
  []
