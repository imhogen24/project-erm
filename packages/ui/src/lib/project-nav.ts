import type { ToolState } from "@imhogen/engine/projects/projects"

// What the sidebar shows inside a project: its workbooks, each with its tools
// and where each tool stands.
export type ProjectNav = {
  id: string
  name: string
  // "T1" or "T3", for the project card at the top of the sidebar.
  tier: string
  workbooks: {
    id: string
    label: string
    // A page of the workbook itself, the first link in its folder, such as
    // Academy's checks and sign-off of a phase.
    page?: { href: string; label: string }
    // More pages of its own, under the first, such as Academy's Thesis in the last
    // phase. One that is not open yet is greyed, and no link.
    morePages?: { href: string; label: string; open: boolean }[]
    // Said to a screen reader before each of its tools that cannot open, in place of
    // the app's own word, such as "Skipped".
    shut?: string
    // Folders inside the workbook's folder, such as WB05's P3a, each shown
    // where its first tool would be. A tool's `folder` names its own.
    folders?: { id: string; label: string }[]
    // Whether the tool can be opened: false until the tool before it is locked.
    // A tool run once per payment milestone, such as D3.3, lists each
    // milestone's record under it.
    tools: {
      toolId: string
      name: string
      folder?: string
      state: ToolState
      open: boolean
      // False for a tool the person's roles may not open: listed greyed out,
      // never a link, and its state is not shown.
      access: boolean
      cycles?: { cycle: number; label: string; state: ToolState }[]
    }[]
  }[]
}
