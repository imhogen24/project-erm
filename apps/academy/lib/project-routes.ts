import type { ProjectOutput } from "@/db/project-lists"
import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"

export type { ProjectOutput, ServiceTrack }

// The routes a project can follow, as data: each one's phases in order, the
// gate at the end of each and its workbook. Every stage reads them here.

export type Phase = {
  // 3 for P3. A route may start at a later number, or skip some.
  number: number
  name: string
  gate: string
  workbook: Workbook
}

export type Route = {
  track: ServiceTrack
  name: string
  // One short word for it, beside the project's name in the bar.
  mark: string
  // Whether a new project may take it. The stage that builds a route's first
  // phase sets this to true; until then a project would have no screens.
  isOpen: boolean
  leavesOut: string
  phases: Phase[]
}

type Named = [number: number, name: string, workbook: Workbook]

const phasesOf = (gate: string, named: Named[]): Phase[] =>
  named.map(([number, name, workbook]) => ({
    number,
    name,
    gate: `${gate}-${number}`,
    workbook,
  }))

const productPhases = phasesOf("AG", [
  [1, "Brief and specifications", "02A"],
  [2, "Concepts", "02B"],
  [3, "Layout and calculations", "02C"],
  [4, "Simulation", "02D"],
  [5, "Parts list and drawings", "02E"],
  [6, "Prototype and tests", "02F"],
  [7, "Thesis and closing", "02G"],
])

const processPhases = phasesOf("PG", [
  [1, "Map the current process", "03A"],
  [2, "Capacity and bottleneck", "03B"],
  [3, "Flow, mass and energy", "03C"],
  [4, "Equipment and utilities", "03D"],
  [5, "Controls and hazards", "03E"],
  [6, "Layout and simulation", "03F"],
  [7, "Standard work", "03G"],
  [8, "Thesis and closing", "03H"],
])

const researchPhases = phasesOf("RG", [
  [1, "Problem and questions", "04A"],
  [2, "Field investigation", "04B"],
  [3, "Literature and earlier inventions", "04C"],
  [4, "Compare technologies", "04D"],
  [5, "Feasibility", "04E"],
  [6, "Experiments", "04F"],
  [7, "Proof of concept", "04G"],
  [8, "Thesis and closing", "04H"],
])

const only = (phases: Phase[], numbers: number[]) =>
  phases.filter(({ number }) => numbers.includes(number))

const PROCESS_LEAVES_OUT =
  "A custom machine is designed in its own product design project."

export const routes: Record<ServiceTrack, Route> = {
  "AC-PD": {
    track: "AC-PD",
    name: "Product design",
    mark: "Product",
    isOpen: true,
    leavesOut:
      "Leaves out plant-level mass and energy balances and hazard studies. Those belong to a process project.",
    phases: productPhases,
  },
  "AC-PR-A": {
    track: "AC-PR-A",
    name: "Improving a process",
    mark: "Process",
    isOpen: true,
    leavesOut: PROCESS_LEAVES_OUT,
    phases: only(processPhases, [1, 2, 6, 7, 8]),
  },
  "AC-PR-B": {
    track: "AC-PR-B",
    name: "New process line",
    mark: "New line",
    isOpen: true,
    leavesOut: PROCESS_LEAVES_OUT,
    phases: only(processPhases, [3, 4, 5, 6, 7, 8]),
  },
  "AC-RD": {
    track: "AC-RD",
    name: "Research",
    mark: "Research",
    isOpen: true,
    leavesOut: "Leaves out detailed CAD until feasibility passes.",
    phases: researchPhases,
  },
}

// The routes a new project may take now. What checks a route takes them as
// input, so a test can open them all.
export const openTracks: readonly ServiceTrack[] = Object.values(routes)
  .filter(({ isOpen }) => isOpen)
  .map(({ track }) => track)

const designTracks = {
  machine: "AC-PD",
  existing_process: "AC-PR-A",
  new_line: "AC-PR-B",
} as const satisfies Record<Exclude<ProjectOutput, "research">, ServiceTrack>

export type DesignTrack = (typeof designTracks)[keyof typeof designTracks]

// The answer that picks each design route, with no research first.
export const designOutputs = {
  "AC-PD": "machine",
  "AC-PR-A": "existing_process",
  "AC-PR-B": "new_line",
} as const satisfies Record<DesignTrack, ProjectOutput>

export const allDesignTracks = [
  "AC-PD",
  "AC-PR-A",
  "AC-PR-B",
] as const satisfies readonly DesignTrack[]

// Whether a route designs a process, whose custom machines are projects of their
// own.
export const isProcessTrack = (track: ServiceTrack) =>
  track === "AC-PR-A" || track === "AC-PR-B"

export type RouteAnswers = {
  output: ProjectOutput
  // Null for research itself, which is not asked this.
  researchFirst: boolean | null
}

// The stored route the two answers pick. Research and design are two linked
// projects, so with research first this project is only the research.
export function trackOf({ output, researchFirst }: RouteAnswers): ServiceTrack {
  return output === "research" || researchFirst ? "AC-RD" : designTracks[output]
}

// The route as people read it, such as "Research, then Product design".
export function routeName({ output, researchFirst }: RouteAnswers): string {
  const { name } = routes[trackOf({ output, researchFirst })]

  return output !== "research" && researchFirst
    ? `${name}, then ${routes[designTracks[output]].name}`
    : name
}

// "P1 Brief and specifications".
export const phaseTitle = ({ number, name }: Phase) => `P${number} ${name}`

// The workbook of the phase a project on this route starts with, such as 03C,
// whose phase is P3, on a new process line.
export const firstWorkbook = (track: ServiceTrack): Workbook =>
  routes[track].phases[0]!.workbook

// The phase of a route a workbook belongs to, if it has one there.
export const phaseOfRoute = (
  track: ServiceTrack,
  workbook: string
): Phase | undefined =>
  routes[track].phases.find((phase) => phase.workbook === workbook)

// The phases of a route that come after this one.
export function phasesAfter(track: ServiceTrack, workbook: Workbook): Phase[] {
  const { phases } = routes[track]
  const at = phases.findIndex((phase) => phase.workbook === workbook)

  return at === -1 ? [] : phases.slice(at + 1)
}

// The next phase of the route. None after the last. Which one an approval opens is
// opensAfter in phase-road.ts.
export const phaseAfter = (
  track: ServiceTrack,
  workbook: Workbook
): Phase | undefined => phasesAfter(track, workbook)[0]

// Whether a workbook's phase is the last of a route, which holds the thesis.
export const isLastWorkbook = (workbook: string): boolean =>
  Object.values(routes).some(
    ({ phases }) => phases.at(-1)?.workbook === workbook
  )

// Whether a workbook's phase comes before another's on some route. Two workbooks may
// share one route and not the next.
export const comesBefore = (workbook: string, later: string): boolean =>
  Object.values(routes).some(({ phases }) => {
    const placeOf = (each: string) =>
      phases.findIndex((phase) => phase.workbook === each)

    return placeOf(workbook) !== -1 && placeOf(workbook) < placeOf(later)
  })
