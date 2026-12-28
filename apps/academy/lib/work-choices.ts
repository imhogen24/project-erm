import type { WorkRow } from "@/lib/project-work"

// What the page Work shows, as its address keeps it. A wrong value counts as the first
// option, which the address leaves out.

export const workViews = ["List", "Cycles"] as const

export const workShows = ["To do", "Finished", "All"] as const

export const workWhoses = ["Everyone", "Mine"] as const

export type WorkChoices = {
  view: (typeof workViews)[number]
  show: (typeof workShows)[number]
  whose: (typeof workWhoses)[number]
}

const VALUES = {
  Cycles: "cycles",
  Finished: "finished",
  All: "all",
  Mine: "mine",
} as const

const valueOf = (option: string) =>
  Object.entries(VALUES).find(([name]) => name === option)?.[1]

type Param = string | string[] | undefined

export const firstOf = (value: Param) =>
  Array.isArray(value) ? value[0] : value

const picked = <Option extends string>(
  options: readonly [Option, ...Option[]],
  param: Param
): Option => {
  const value = firstOf(param)

  return (
    options.find(
      (option) => value !== undefined && valueOf(option) === value
    ) ?? options[0]
  )
}

export const readWorkChoices = (
  params: Record<string, Param>
): WorkChoices => ({
  view: picked(workViews, params.view),
  show: picked(workShows, params.show),
  whose: picked(workWhoses, params.whose),
})

// The page's query with its question mark, or nothing for the page as it opens first.
// Show and Whose belong to the list, and a picked cycle to the view Cycles.
export function workQuery(
  { view, show, whose }: Partial<WorkChoices>,
  cycle?: number
): string {
  const query = new URLSearchParams()

  const kept = view === "Cycles" ? { view } : { show, whose }

  for (const [name, option] of Object.entries(kept)) {
    const value = option && valueOf(option)

    if (value) {
      query.set(name, value)
    }
  }

  if (view === "Cycles" && cycle !== undefined) {
    query.set("cycle", String(cycle))
  }

  const text = query.toString()

  return text && `?${text}`
}

const progressOf = { "To do": "toDo", Finished: "finished" } as const

export const chosenWork = (
  rows: readonly WorkRow[],
  { show, whose }: Pick<WorkChoices, "show" | "whose">
) =>
  rows.filter(
    ({ progress, isMine }) =>
      (show === "All" || progress === progressOf[show]) &&
      (whose === "Everyone" || isMine)
  )

export const nothingChosen = ({
  show,
  whose,
}: Pick<WorkChoices, "show" | "whose">) => {
  if (whose === "Mine") {
    return "Nothing here is yours"
  }

  return show === "Finished" ? "Nothing finished yet" : "Nothing to do now"
}
