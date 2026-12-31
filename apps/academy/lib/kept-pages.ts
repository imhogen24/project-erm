import type { KeptKind } from "@/db/kept-page-lists"
import type { Ring } from "@/lib/states"

// The pages somebody has open in a project and those they pinned, as the menus and the strip
// show them. The rules of both are here, for the server and the screen alike.

// At most so many stand in the strip of a project.
export const MOST_OPEN = 8

export const MOST_PINS = 10

export const PINS_FULL = `${MOST_PINS} pages are pinned. Unpin one first.`

// What a page is, and never its address.
export type PageRef = {
  // None for a page outside a project.
  projectId?: string
  kind: KeptKind
  // The ID of a screen or of the minutes, or the key of a page of the menu.
  key: string
}

export type KeptPage = PageRef & {
  // "P1.6 Master Design Spec", the title of minutes, or the name of a page.
  label: string
  href: string
  // Where a screen, minutes or a phase stands. Another page has no state.
  ring?: { is: Ring; word: string }
  // What it belongs to where its name does not say so: its project, or its workspace.
  of?: string
}

export type OpenPage = KeptPage & {
  // In milliseconds.
  openedAt: number
  seenAt: number
}

export type KeptPages = {
  // When the server read them. Of two readings the later one counts.
  asOf: number
  // The project whose open pages these are.
  projectId?: string
  open: OpenPage[]
  pins: KeptPage[]
}

export const pageId = ({ projectId = "", kind, key }: PageRef) =>
  `${projectId} ${kind} ${key}`

const isSame = (one: PageRef, other: PageRef) => pageId(one) === pageId(other)

// Those that stay when there are too many: the ones looked at last, each in its place.
export function withinMost(open: readonly OpenPage[]): OpenPage[] {
  const stay = new Set(
    open
      .toSorted((one, other) => other.seenAt - one.seenAt)
      .slice(0, MOST_OPEN)
      .map(pageId)
  )

  return open.filter((page) => stay.has(pageId(page)))
}

// The strip once a page was opened: it keeps the place it has, or stands last. What it says
// now takes the place of what was known.
export function withOpened(
  open: readonly OpenPage[],
  page: KeptPage,
  now: number
): OpenPage[] {
  const seenAt = Math.max(now, ...open.map((each) => each.seenAt + 1))

  return withinMost(
    open.some((each) => isSame(each, page))
      ? open.map((each) =>
          isSame(each, page)
            ? { ...page, openedAt: each.openedAt, seenAt }
            : each
        )
      : [...open, { ...page, openedAt: now, seenAt }]
  )
}

// What is left once a page was closed, and which one is next: the one to its right, or to its
// left for the last. None when it was the only one, or is not there.
export function afterClosing<Page extends PageRef>(
  open: readonly Page[],
  page: PageRef
): { left: Page[]; next?: Page } {
  const at = open.findIndex((each) => isSame(each, page))
  const left = open.filter((each) => !isSame(each, page))

  return at === -1 ? { left } : { left, next: left[at] ?? left[at - 1] }
}
