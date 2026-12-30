"use client"

import { useRouter } from "next/navigation"
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"

import { CommandMenu } from "@imhogen/ui/components/command-menu"
import { RingSign } from "@/components/look/state"
import {
  commandGroupsOf,
  commandSourceOf,
  type AcademyRow,
} from "@/lib/command-rows"
import type { PhaseTree } from "@/lib/phase-tree"
import { isApproved, type ShownPhaseState } from "@/lib/phase-state"
import { DEMO_PATH } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import { noteOfPhase, progressOf, type Progress } from "@/lib/road-progress"

const TRACK = "AC-PD" as const

// The phase of the sample project that can be moved on here, and the one after it.
const MOVED = "02B"

const AFTER = "02C"

export type LiveState = Extract<
  ShownPhaseState,
  "open" | "in_review" | "sent_back" | "approved"
>

const screenStates = {
  open: "draft",
  in_review: "submitted",
  sent_back: "draft",
  approved: "locked",
} as const satisfies Record<LiveState, string>

type Live = {
  state: LiveState
  move: (to: LiveState) => void
  tree: PhaseTree
  progress: Progress
}

const LivePhase = createContext<Live | undefined>(undefined)

export function useLivePhase() {
  const live = useContext(LivePhase)

  if (!live) {
    throw new Error("useLivePhase is used outside LivePhaseProvider.")
  }

  return live
}

// The sample project with one phase that moves when somebody presses a button of the page.
// Its menu, bar, rows and search are the app's own parts and read it from here, as the app's
// read it from the server.
export function LivePhaseProvider({
  phases,
  children,
}: {
  phases: PhaseTree
  children: ReactNode
}) {
  const router = useRouter()
  const [state, setState] = useState<LiveState>("open")

  const live = useMemo<Live>(() => {
    const stateOf = (workbook: string, was: ShownPhaseState) =>
      workbook === MOVED
        ? state
        : workbook === AFTER && isApproved(state)
          ? "open"
          : was

    const opened = routes[TRACK].phases.map(({ workbook }) => ({
      workbook,
      state: stateOf(
        workbook,
        phases.workbooks.find(({ id }) => id === workbook)?.state ?? "not_open"
      ),
      isThesisOnly: false,
    }))

    const tree: PhaseTree = {
      ...phases,
      workbooks: phases.workbooks.map((phase, index) => ({
        ...phase,
        state: stateOf(phase.id, phase.state),
        note: noteOfPhase({
          track: TRACK,
          opened,
          phase: routes[TRACK].phases[index]!,
          screens: phase.tools.map((tool) => ({
            isStarted: tool.state !== "notStarted",
          })),
        }),
        tools:
          phase.id === MOVED
            ? phase.tools.map((tool) => ({
                ...tool,
                state: screenStates[state],
              }))
            : phase.tools,
      })),
    }

    return {
      state,
      move: setState,
      tree,
      progress: progressOf(TRACK, opened),
    }
  }, [phases, state])

  const source = commandSourceOf({
    links: {
      home: DEMO_PATH,
      work: [],
      supervisors: [],
      finance: [],
      workspaces: [],
    },
    projects: [],
    inside: {
      project: { id: "demo", serviceTrack: TRACK },
      phases: live.tree,
      pages: [{ key: "overview", href: DEMO_PATH, label: "Overview" }],
    },
  })

  return (
    <LivePhase value={live}>
      <CommandMenu<AcademyRow>
        title="Search"
        placeholder="Search screens and phases"
        // Only what leads to a page: the panels of minutes and standards are not here.
        groupsOf={(search) =>
          commandGroupsOf(source, { minutes: [], records: [] }, search).flatMap(
            (group) => {
              const rows = group.rows.flatMap((row) =>
                row.action.kind === "page"
                  ? [{ ...row, sign: row.ring && <RingSign ring={row.ring} /> }]
                  : []
              )

              return rows.length > 0 ? [{ ...group, rows }] : []
            }
          )
        }
        onPick={({ action }) => {
          if (action.kind === "page") {
            router.push(action.href)
          }
        }}
      >
        {children}
      </CommandMenu>
    </LivePhase>
  )
}
