import type { ProjectResult, ResultStatus } from "@/lib/linked-rows"

// What became of each custom machine of a process project: one nobody sells, which a
// linked product design project can design. 03H-P8.3 shows them.

export const LINKED = "Linked"

export const FINISHED = "Finished"

export const WAITING_LIST = "Waiting list"

const shownAs: Record<ResultStatus, string> = {
  started: LINKED,
  finished: FINISHED,
  waiting: WAITING_LIST,
}

// A type and not an interface, so it can stand among a screen's answers.
export type CustomMachine = {
  machine: string
  name: string
  from: string
  status: string
  project: string
}

// Only words. A reader of this project may not open the linked one, so its address, and
// the ID the address is made of, never go with them.
export const customMachinesOf = (
  results: readonly ProjectResult[]
): CustomMachine[] =>
  results.map(({ result, phase, status, linked }) => ({
    machine: result.id,
    name: result.name,
    from: `P${phase.number}`,
    status: shownAs[status],
    project: linked ? `${linked.title}, ${linked.code}` : "-",
  }))
