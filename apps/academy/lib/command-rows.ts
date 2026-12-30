import { shownDay } from "@imhogen/engine/fields/shown-day"
import type {
  CommandRow,
  CommandRows,
} from "@imhogen/ui/components/command-menu"
import { holdsEveryWord, plain } from "@imhogen/ui/lib/search-options"

import type { AppLinks, ProjectLink } from "@/lib/menu-links"
import type { MinutesLine } from "@/lib/minutes/shown"
import type { PhaseTree } from "@/lib/phase-tree"
import {
  minutesPdfPath,
  projectPath,
  recordDataPath,
  recordXlsxPath,
  screenPdfPath,
  toolPath,
} from "@/lib/project-paths"
import { phaseTitle, routes, type ServiceTrack } from "@/lib/project-routes"
import type { ProjectState } from "@/lib/project-state"
import {
  findStandards,
  lettersAndDigits,
  standards,
  type Standard,
} from "@/lib/standards"
import { shownStateOf, states, wordOf, type Ring } from "@/lib/states"
import { shownToolId, toolTitle } from "@/lib/tool-id"

// What the command menu offers: the groups and rows of a search, worked out from what
// AppFrame read for the sidebar and what the server gave as the menu opened. How to add
// a group is in docs/ACADEMY_STUDIOS.

type Page = {
  href: string
  label: string
  detail?: string
  ring?: Ring
}

type Screen = { toolId: string; name: string; isOpen: boolean; state: Shown }

type Shown = { ring: Ring; word: string }

type CommandPhase = {
  id: string
  // "P1 Brief and specifications".
  title: string
  // "Brief and specifications".
  name: string
  page?: Page
  state: Shown
  screens: Screen[]
}

// What the page sends along for the menu. Nothing in it says that an unfinished draft
// is there.
export type CommandSource = {
  // The project that is open.
  project?: {
    id: string
    pages: Page[]
    phases: CommandPhase[]
    // The phase that opened last.
    newest?: string
  }
  // The person's pages outside a project.
  pages: Page[]
  projects: { id: string; title: string; code: string; state: ProjectState }[]
}

// What the server gives each time the menu opens inside a project.
export type CommandExtras = {
  minutes: Pick<MinutesLine, "id" | "title" | "state" | "date">[]
  // The record of each open screen that has one.
  records: { toolId: string; recordId: string }[]
}

// The screen whose page is open, and the earlier version it shows.
export type ScreenHere = { toolId: string; version?: number }

export type CommandAction =
  | { kind: "page"; href: string }
  | { kind: "download"; href: string }
  // Without an ID, the panel as its button opens it.
  | { kind: "minutes"; id?: string }
  | { kind: "standards"; key?: string }

export type AcademyRow = CommandRow & {
  action: CommandAction
  // Where a phase or a screen stands. Its word is the end of `detail`.
  ring?: Ring
}

export function commandSourceOf({
  links,
  projects,
  inside,
}: {
  links: AppLinks
  projects: CommandSource["projects"]
  inside?: {
    project: { id: string; serviceTrack: ServiceTrack }
    phases: PhaseTree
    pages: ProjectLink[]
  }
}): CommandSource {
  return {
    pages: [
      ...links.work.map(({ href, label }) => ({ href, label })),
      ...(links.inbox
        ? [{ href: links.inbox.href, label: links.inbox.label }]
        : []),
      ...links.supervisors.map(({ href, label, title }) => ({
        href,
        label,
        // An association's full name is its name.
        detail: title === label ? undefined : title,
      })),
      ...links.finance,
      ...links.workspaces.map(({ href, label }) => ({
        href,
        label,
        detail: "Workspace",
      })),
    ],
    projects: projects
      .filter(({ id }) => id !== inside?.project.id)
      .map(({ id, title, code, state }) => ({ id, title, code, state })),
    ...(inside && {
      project: {
        id: inside.project.id,
        newest: inside.phases.newest,
        pages: [
          ...inside.pages.map(({ href, label }) => ({ href, label })),
          ...inside.phases.workbooks.flatMap(({ morePages = [] }) =>
            morePages
              .filter(({ open }) => open)
              .map(({ href, label }) => ({ href, label }))
          ),
        ],
        phases: inside.phases.workbooks.map(
          ({ id, label, page, state, tools }) => {
            const phase = routes[inside.project.serviceTrack].phases.find(
              ({ workbook }) => workbook === id
            )

            return {
              id,
              title: phase ? phaseTitle(phase) : label,
              name: label,
              page,
              state: states.phase[state],
              screens: tools.map(({ toolId, name, open, state: own }) => ({
                toolId,
                name,
                isOpen: open,
                // One that cannot open says why, and nothing of its own.
                state: open
                  ? states.screen[own]
                  : states.phase[state === "skipped" ? "skipped" : "not_open"],
              })),
            }
          }
        ),
      },
    }),
  }
}

// A row with what a search finds it by, beside its name and its second part.
type Entry = AcademyRow & {
  // Its number or ID, found by its letters and digits, so "p16" finds P1.6.
  code?: string
  // More words that find it.
  words?: string
}

type Group = CommandRows<Entry> & {
  // Left out before anything is typed.
  isSearched?: boolean
}

const together = (...parts: (string | false | undefined | null)[]) =>
  parts.filter(Boolean).join(", ")

// Export PDF, Export Excel and Export data of a screen, as Export on its page gives them.
function downloads(
  id: string,
  title: string,
  asked: Parameters<typeof screenPdfPath>[0]
): Entry[] {
  const { toolId, recordId, version } = asked

  const entry = {
    detail: together(title, version !== undefined && `version ${version}`),
    code: shownToolId(toolId),
  }

  return [
    {
      ...entry,
      id: `${id}:pdf`,
      name: "Export PDF",
      words: `download ${toolId}`,
      action: { kind: "download", href: screenPdfPath(asked) },
    },
    {
      ...entry,
      id: `${id}:xlsx`,
      name: "Export Excel",
      words: `download xlsx spreadsheet ${toolId}`,
      action: { kind: "download", href: recordXlsxPath(recordId, version) },
    },
    {
      ...entry,
      id: `${id}:data`,
      name: "Export data",
      words: `download json ${toolId}`,
      action: { kind: "download", href: recordDataPath(recordId, version) },
    },
  ]
}

const pageEntry = ({ href, label, detail, ring }: Page): Entry => ({
  id: `page:${label}:${href}`,
  name: label,
  detail,
  ring,
  action: { kind: "page", href },
})

// One that is over says so. The others need no word: they are under way.
const overState = (state: ProjectState) =>
  state === "completed" || state === "closed"
    ? shownStateOf("project", state)
    : undefined

const minutesName = ({ title }: CommandExtras["minutes"][number]) =>
  title.trim() || "No title"

const minutesFacts = ({ state, date }: CommandExtras["minutes"][number]) =>
  together(wordOf("meeting_minutes", state), date && shownDay(date))

// Every group with every row, in the order of the menu.
function allGroups(
  { project, pages, projects }: CommandSource,
  { minutes, records }: CommandExtras,
  search: string,
  here?: ScreenHere
): Group[] {
  const phases = project?.phases ?? []

  const recordOf = new Map(
    records.map(({ toolId, recordId }) => [toolId, recordId])
  )

  const screens = phases.flatMap((phase) =>
    phase.screens.map((screen) => ({
      ...screen,
      phase,
      title: toolTitle(screen),
      recordId: screen.isOpen ? recordOf.get(screen.toolId) : undefined,
    }))
  )

  const shown = screens.filter(
    ({ isOpen, phase }) =>
      search !== "" || (isOpen && phase.id === project?.newest)
  )

  const phasePages = phases.flatMap(({ title, page, state }) =>
    page
      ? [
          {
            href: page.href,
            label: title,
            detail: together(page.label, state.word),
            ring: state.ring,
          },
        ]
      : []
  )

  return [
    {
      heading: "This screen",
      rows: screens.flatMap(({ toolId, title, recordId }) =>
        project && recordId && toolId === here?.toolId
          ? downloads("this", title, {
              projectId: project.id,
              toolId,
              recordId,
              version: here.version,
            })
          : []
      ),
    },
    {
      heading: "Actions",
      rows: [
        ...(project
          ? [
              {
                id: "open:minutes",
                name: "Open meeting minutes",
                action: { kind: "minutes" as const },
              },
            ]
          : []),
        {
          id: "open:standards",
          name: "Open standards and methods",
          action: { kind: "standards" },
        },
      ],
    },
    {
      heading: "Screens",
      rows: project
        ? shown.map(({ toolId, title, isOpen, state, phase }) => ({
            id: `screen:${toolId}`,
            name: title,
            detail: together(phase.name, state.word),
            ring: state.ring,
            isOff: !isOpen,
            code: shownToolId(toolId),
            words: toolId,
            action: { kind: "page", href: toolPath(project.id, toolId) },
          }))
        : [],
    },
    {
      heading: "Pages",
      rows: [
        ...(project?.pages ?? []),
        ...(search === "" ? [] : phasePages),
        ...pages,
      ].map(pageEntry),
    },
    {
      heading: "Projects",
      isSearched: project !== undefined,
      rows: projects.map(({ id, title, code, state }) => ({
        id: `project:${id}`,
        name: title,
        detail: together(code, overState(state)?.word),
        ring: overState(state)?.ring,
        code,
        action: { kind: "page", href: projectPath(id) },
      })),
    },
    {
      heading: "Meeting minutes",
      isSearched: true,
      rows: minutes.map((each) => ({
        id: `minutes:${each.id}`,
        name: minutesName(each),
        detail: minutesFacts(each),
        ring: shownStateOf("meeting_minutes", each.state).ring,
        action: { kind: "minutes", id: each.id },
      })),
    },
    {
      heading: "Downloads",
      isSearched: true,
      rows: [
        ...screens.flatMap(({ toolId, title, recordId }) =>
          project && recordId
            ? downloads(`export:${toolId}`, title, {
                projectId: project.id,
                toolId,
                recordId,
              })
            : []
        ),
        ...minutes.map((each) => ({
          id: `minutes:${each.id}:pdf`,
          name: "Export PDF",
          detail: together(minutesName(each), minutesFacts(each)),
          words: "download",
          action: { kind: "download" as const, href: minutesPdfPath(each.id) },
        })),
      ],
    },
  ]
}

const isFound = ({ name, detail, words, code = "" }: Entry, search: string) => {
  const bareCode = lettersAndDigits(code)

  return holdsEveryWord(together(name, detail, words), search, (word) =>
    bareCode.includes(lettersAndDigits(word))
  )
}

// Found as the panel finds them, in its order: the workspace's own first.
const standardsFound = (
  search: string,
  own: readonly Standard[]
): CommandRows<Entry> => ({
  heading: "Standards and methods",
  rows: [own, standards]
    .flatMap((entries) =>
      (["Standards", "Methods"] as const).flatMap((show) =>
        findStandards(entries, search, show)
      )
    )
    .map(({ key, code, name, usedFor, workspace }) => ({
      id: `standard:${key}`,
      name: code ?? name,
      // Two entries can have one code, so an own one says whose it is.
      detail: together(code === undefined ? usedFor : name, workspace),
      action: { kind: "standards", key },
    })),
})

// The rows that can be picked first, then those whose name starts with the search. The
// others keep their order.
function inOrder(rows: Entry[], search: string) {
  const start = plain(search)

  const place = ({ isOff, name }: Entry) =>
    (isOff ? 2 : 0) + (plain(name).startsWith(start) ? 0 : 1)

  return rows.toSorted((one, other) => place(one) - place(other))
}

// The groups of a search, "" before anything is typed. Those without rows are left out.
export function commandGroupsOf(
  source: CommandSource,
  extras: CommandExtras,
  typed: string,
  here?: ScreenHere,
  // The own entries of the workspace whose page is open.
  own: readonly Standard[] = []
): CommandRows<AcademyRow>[] {
  const search = typed.trim()
  const groups = allGroups(source, extras, search, here)

  if (search === "") {
    return groups.filter(
      ({ rows, isSearched }) => rows.length > 0 && !isSearched
    )
  }

  const found = groups.map(({ heading, rows }) => ({
    heading,
    rows: rows.filter((row) => isFound(row, search)),
  }))

  // They stand between the projects and the minutes.
  found.splice(
    found.findIndex(({ heading }) => heading === "Meeting minutes"),
    0,
    standardsFound(search, own)
  )

  return found
    .filter(({ rows }) => rows.length > 0)
    .map(({ heading, rows }) => ({ heading, rows: inOrder(rows, search) }))
}
