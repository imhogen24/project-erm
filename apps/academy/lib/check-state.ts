import type { ToolState } from "@imhogen/engine/projects/projects"

import { isApproved, type ShownPhaseState } from "@/lib/phase-state"
import type { StateOf } from "@/lib/states"

type OnScreen = { toolId: string }

export type FoundCheck = {
  problem?: string
  screen: OnScreen
  alsoScreen?: OnScreen
  alsoScreens?: readonly OnScreen[]
}

// Every screen a check reads.
export const screensOfCheck = <Screen>({
  screen,
  alsoScreen,
  alsoScreens = alsoScreen ? [alsoScreen] : [],
}: {
  screen: Screen
  alsoScreen?: Screen
  alsoScreens?: readonly Screen[]
}) => [screen, ...alsoScreens]

export type StatedCheck<Check> = Check & {
  is: StateOf<"check">
  // It fails only because nobody began its screens.
  isWaiting: boolean
}

// The checks of a phase with how each stands, once for the dial, the list and the bar of a
// page, so that they never disagree. One that fails is red only once the work was handed in
// and somebody looks at it, or did. Before that, and while it waits for screens nobody
// began, nothing went wrong: it is not done yet.
export function statedChecks<Check extends FoundCheck>(
  checks: readonly Check[],
  {
    state,
    screens = [],
    wasChecked = true,
  }: {
    // Of the phase.
    state: ShownPhaseState
    screens?: readonly { toolId: string; state: ToolState }[]
    // Nothing was checked yet in a phase that is not open, nor in one that was approved
    // without being submitted.
    wasChecked?: boolean
  }
): StatedCheck<Check>[] {
  const isJudged = state === "in_review" || isApproved(state)

  const unstarted = new Set(
    screens.flatMap((screen) =>
      screen.state === "notStarted" ? [screen.toolId] : []
    )
  )

  return checks.map((check) => {
    const isWaiting =
      check.problem !== undefined &&
      screensOfCheck<OnScreen>(check).every(({ toolId }) =>
        unstarted.has(toolId)
      )

    return {
      ...check,
      isWaiting,
      is: !wasChecked
        ? "unchecked"
        : check.problem === undefined
          ? "passed"
          : isJudged && !isWaiting
            ? "failed"
            : "not_yet",
    }
  })
}
