import { PAYMENTS_PATH } from "@/lib/finance-payments"
import type { AppLinks, ProjectLink, WorkLink } from "@/lib/menu-links"

// Where each link of lib/menu-links.ts stands: a tab in view, or under More at the end of
// them. The tabs and the phone's Menu both read it here, in the same order.

// How many things wait behind a place, and what one and several of them are.
export type Waiting = { count: number; one: string; many: string }

export type MenuPlace = {
  // Which icon it has where it is a row (components/look/menu-places.tsx).
  icon:
    | ProjectLink["key"]
    | WorkLink["key"]
    | "waiting-list"
    | "supervisor-teams"
    | "group"
    | "vouchers"
    | "payments"
  href: string
  label: string
  // More than the name says, on hover.
  title?: string
  waiting?: Waiting
}

// A panel over the page has a place among the others, and is no page.
export type MinutesPlace = { opens: "minutes" }

export type MenuGroup = { name?: string; places: MenuPlace[] }

export type MenuPlaces = {
  shown: (MenuPlace | MinutesPlace)[]
  more: MenuGroup[]
}

export const isPage = (place: MenuPlace | MinutesPlace): place is MenuPlace =>
  "href" in place

// The most tabs that may be in view, More among them (docs/UI_CONTEXT/_.md, UX-01).
export const MOST_TABS = 6

const TABS: readonly ProjectLink["key"][] = [
  "overview",
  "work",
  "team",
  "calendar",
]

// The places of a project: those used every day, then Minutes, and the rest under More.
export function projectPlaces(pages: readonly ProjectLink[]): MenuPlaces {
  const placesOf = (isTab: boolean) =>
    pages.flatMap(({ key, href, label }) =>
      TABS.includes(key) === isTab ? [{ icon: key, href, label }] : []
    )

  return {
    shown: [...placesOf(true), { opens: "minutes" }],
    more: [{ places: placesOf(false) }],
  }
}

const counted = {
  reviews: { one: "phase to review", many: "phases to review" },
  invitations: { one: "invitation to answer", many: "invitations to answer" },
} as const

const isCounted = (key: string): key is keyof typeof counted => key in counted

// The places outside a project, in groups.
function appGroups({ work, supervisors, finance }: AppLinks): MenuGroup[] {
  return [
    {
      places: work.map(({ key, href, label, count = 0 }) => ({
        icon: key,
        href,
        label,
        ...(isCounted(key) && { waiting: { count, ...counted[key] } }),
      })),
    },
    {
      name: "Supervisors",
      places: supervisors.map(({ href, label, title, waiting, isTeams }) => ({
        icon: isTeams
          ? ("supervisor-teams" as const)
          : waiting === undefined
            ? ("group" as const)
            : ("waiting-list" as const),
        href,
        label,
        title,
        ...(waiting !== undefined && {
          waiting: {
            count: waiting,
            one: "supervisor to confirm or replace",
            many: "supervisors to confirm or replace",
          },
        }),
      })),
    },
    {
      name: "Finance",
      places: finance.map(({ href, label }) => ({
        icon:
          href === PAYMENTS_PATH
            ? ("payments" as const)
            : ("vouchers" as const),
        href,
        label,
      })),
    },
  ].filter(({ places }) => places.length > 0)
}

// As many as fit are tabs, in the order of the links. With more than that the last tab is
// More, and holds the rest in their groups.
export function appPlaces(links: AppLinks): MenuPlaces {
  const groups = appGroups(links)
  const all = groups.flatMap(({ places }) => places)

  if (all.length <= MOST_TABS) {
    return { shown: all, more: [] }
  }

  const shown = all.slice(0, MOST_TABS - 1)

  return {
    shown,
    more: groups
      .map(({ name, places }) => ({
        name,
        places: places.filter((place) => !shown.includes(place)),
      }))
      .filter(({ places }) => places.length > 0),
  }
}
