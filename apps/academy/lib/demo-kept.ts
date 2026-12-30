import { demoPhaseTree, DEMO_TITLE } from "@/lib/demo-project"
import type { KeptPage } from "@/lib/kept-pages"
import { shownStateOf, type StateKind, type StateOf } from "@/lib/states"
import { toolTitle } from "@/lib/tool-id"

// Pages of the sample project as somebody would keep them, for /design.
export type DemoPage = Pick<KeptPage, "key" | "label" | "ring" | "of">

const ringOf = <Kind extends StateKind>(kind: Kind, is: StateOf<Kind>) => {
  const { ring, word } = shownStateOf(kind, is)

  return { is: ring, word }
}

export type DemoKept = {
  // Eight at least.
  screens: DemoPage[]
  minutes: DemoPage
  // Ten.
  pins: DemoPage[]
}

export function demoKept(): DemoKept {
  const screens = demoPhaseTree().workbooks.flatMap(({ tools }) =>
    tools
      .filter(({ open }) => open)
      .map(({ toolId, name, state }) => ({
        key: toolId,
        label: toolTitle({ toolId, name }),
        ring: ringOf("screen", state),
      }))
  )

  return {
    screens,
    minutes: {
      key: "minutes",
      label: "Stakeholder Discovery — Cassava Processing Cooperative",
      ring: ringOf("meeting_minutes", "finalized"),
    },
    pins: [
      screens[5]!,
      { key: "calendar", label: "Calendar" },
      { key: "team", label: "Team", of: DEMO_TITLE },
      { key: "work", label: "Work" },
      { key: "limits", label: "Limits" },
      { key: "inbox", label: "Inbox" },
      ...screens.slice(0, 4),
    ],
  }
}
