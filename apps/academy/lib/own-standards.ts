import { z } from "zod"

import { standardKinds, standardLengths } from "@/db/standard-lists"
import { lettersAndDigits, type Standard } from "@/lib/standards"
import { workspacePath } from "@/lib/workspace-path"

// A workspace's own standards library: what its page, its dialogs, the panel and its
// server functions share. IMHOGEN's own entries are in lib/standards.ts.

export const standardsPath = (workspaceId: string) =>
  `${workspacePath(workspaceId)}/standards`

export const MOST_ENTRIES = 200

export const ADD_ENTRY_ID = "add-entry"

// Takes the focus when the last entry goes and nothing can be added.
export const SEE_PLANS_ID = "see-plans"

export const editButtonId = (entryId: string) => `edit-${entryId}`

export const ownStandardMessages = {
  kind: "Choose one.",
  name: "Enter a name.",
  usedFor: "Say what it is used for.",
  noLetter: "Use at least one letter or number.",
  full: `A library holds at most ${MOST_ENTRIES} entries. Remove one first.`,
  changed: "This was changed already. Reload the page.",
  notLoaded: "Your workspace's entries could not be loaded.",
  notSearched:
    "Your workspace's standards could not be loaded. Close the menu and open it again.",
  searching: "Loading your workspace's standards…",
} as const

// Spaces around a text are taken off before it is checked.
const short = (field: keyof typeof standardLengths) => {
  const most = standardLengths[field]

  return z
    .string()
    .trim()
    .max(most, `At most ${most.toLocaleString("en")} characters.`)
}

const hasLetter = (text: string) => text === "" || lettersAndDigits(text) !== ""

export const ownStandardFields = z.object({
  kind: z.string().pipe(z.enum(standardKinds, ownStandardMessages.kind)),
  code: short("code").refine(hasLetter, ownStandardMessages.noLetter),
  name: short("name")
    .min(1, ownStandardMessages.name)
    .refine(hasLetter, ownStandardMessages.noLetter),
  usedFor: short("usedFor").min(1, ownStandardMessages.usedFor),
  text: short("text"),
})

export type OwnStandardFields = z.input<typeof ownStandardFields>

type Named = { code: string | null; name: string }

// What two entries of one library are compared by: their codes, or their names when
// neither has a code, by letters and digits alone.
const comparedBy = ({ code, name }: Named) =>
  code === null
    ? `name ${lettersAndDigits(name)}`
    : `code ${lettersAndDigits(code)}`

export const isSameEntry = (one: Named, other: Named) =>
  comparedBy(one) === comparedBy(other)

// What the person who added the second one reads, and under which field.
export const sameEntryProblem = ({ code, name }: Named) =>
  code === null
    ? {
        field: "name" as const,
        message: `This library already has an entry named ${name}.`,
      }
    : {
        field: "code" as const,
        message: `This library already has an entry with the code ${code}.`,
      }

const { compare } = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
})

type Placed = Named & { kind: Standard["kind"]; id: string }

// Standards before methods. In each, those with a code by code, WS-2 before WS-10, then
// the others by name.
export const inLibraryOrder = <Entry extends Placed>(
  entries: readonly Entry[]
): Entry[] =>
  entries.toSorted(
    (one, other) =>
      standardKinds.indexOf(one.kind) - standardKinds.indexOf(other.kind) ||
      Number(one.code === null) - Number(other.code === null) ||
      compare(one.code ?? "", other.code ?? "") ||
      compare(one.name, other.name) ||
      compare(one.id, other.id)
  )

// How a question and a button name an entry: "WS-01 Welds on food machines".
export const entryLabel = ({ code, name }: Named) =>
  code === null ? name : `${code} ${name}`

// A row of the page.
export type LibraryEntry = Placed & {
  usedFor: string
  text: string | null
  changedAt: Date
  changedBy: string
}

// The open page's workspace, once it has entries of its own. On a page of a project they
// are read through the project, as its supervisor is no member of the workspace.
export type StandardsPlace = {
  workspaceId: string
  name: string
  projectId?: string
}

// What the panel and Search show of them.
export type OwnStandards = {
  name: string
  state: "reading" | "found" | "failed"
  entries: Standard[]
}
