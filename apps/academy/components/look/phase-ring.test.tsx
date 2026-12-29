// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import { PhaseRing } from "@/components/look/phase-ring"
import type { ShownPhaseState } from "@/lib/phase-state"

const drawn = (state: ShownPhaseState) => {
  const html = renderToStaticMarkup(<PhaseRing state={state} />)

  return {
    // The orange is only in a ring that is not empty.
    isLit: html.includes("--look-mark"),
    circles: html.split("<circle").length - 1,
    paths: html.split("<path").length - 1,
  }
}

const full = { isLit: true, circles: 1, paths: 1 }

const partly = { isLit: true, circles: 2, paths: 0 }

const empty = { isLit: false, circles: 1, paths: 0 }

it.each<[ShownPhaseState, ReturnType<typeof drawn>]>([
  ["approved", full],
  ["approved_thesis_only", full],
  ["open", partly],
  ["in_review", partly],
  ["sent_back", partly],
  ["open_for_change", partly],
  ["not_open", empty],
  // A line through it.
  ["skipped", { ...empty, paths: 1 }],
])("the ring of a phase that is %s", (state, ring) => {
  expect(drawn(state)).toEqual(ring)
})
