import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { numberOf } from "@/lib/cell-values"
import type { FinishedMachine } from "@/lib/finished-machine"
import type { GivenList } from "@/lib/gate"
import { partsCostOf, partsMassOf, partsOf } from "@/lib/parts-list"
import type { MachineSize } from "@/lib/placed-machines"
import { machineDimensionsOf } from "@/lib/prelim-layout"
import { isProcessTrack, type ServiceTrack } from "@/lib/project-routes"
import { phaseCode } from "@/lib/phase-changes"
import { MASTER_BOM, PRELIM_LAYOUT } from "@/lib/tool-id"
import { whyNotLinked } from "@/server/phases/read-road"
import { finalApprovalOf } from "@/server/projects/finish-project"
import type { Project } from "@/server/projects/with-project"
import { answersInForce } from "@/server/thesis/approved-work"

import { linksFrom } from "./links"
import { resultsOfProject } from "./project-results"

type Source = Pick<Project, "id" | "name" | "serviceTrack">

// Whether a machine that was designed in a project on `made` goes back to one on
// `source`.
export const sendsMachinesTo = (source: ServiceTrack, made: ServiceTrack) =>
  isProcessTrack(source) && made === "AC-PD"

const TAKEN_FROM: readonly Workbook[] = ["02C", "02E"]

function sizeOf(answers: ReadonlyMap<string, JsonObject>): MachineSize {
  const sides = machineDimensionsOf(answers.get(PRELIM_LAYOUT))
  // The three fixed rows of Overall size: length, width and height.
  const [length, width, height] = sides.map(({ machine }) => machine)

  return {
    length,
    width,
    height,
    dryMass: partsMassOf(answers.get(MASTER_BOM)),
  }
}

// What the machines of a process project sent back: each that was started from one of its
// results, and whose own project has its final approval with a full pass. Also those the
// process project names no more. It is read from the machine's project each time, which
// cannot change any more. It checks nobody's rights: the caller does.
export async function finishedMachinesOf(
  database: Reader,
  source: Source
): Promise<FinishedMachine[]> {
  if (
    !isProcessTrack(source.serviceTrack) ||
    !(await linksFrom(database, source.id)).some(
      ({ project }) => project.status === "completed"
    )
  ) {
    return []
  }

  const machines: FinishedMachine[] = []

  for (const { status, linked, result, isGone } of await resultsOfProject(
    database,
    source
  )) {
    if (status !== "finished" || !linked) {
      continue
    }

    const [project] = await database
      .select()
      .from(projects)
      .where(eq(projects.id, linked.projectId))

    if (
      !project ||
      !sendsMachinesTo(source.serviceTrack, project.serviceTrack) ||
      (await whyNotLinked(database, project))
    ) {
      continue
    }

    const inForce = (await answersInForce(database, project)).filter(
      ({ phase }) => TAKEN_FROM.includes(phase.workbook)
    )

    const answers = new Map(inForce.flatMap((each) => [...each.answers]))
    const bom = answers.get(MASTER_BOM)

    const factOf = (key: keyof MachineSize) =>
      numberOf(result.facts.find((fact) => fact.key === key)?.value)

    const planned = {
      length: factOf("length"),
      width: factOf("width"),
      height: factOf("height"),
      dryMass: factOf("dryMass"),
    }

    machines.push({
      id: result.id,
      name: result.name,
      isGone,
      project: {
        id: project.id,
        title: project.name,
        code: project.requestId,
      },
      finishedAt: (await finalApprovalOf(database, project))?.at,
      takenFrom: inForce.map(
        ({ phase, version }) => `${phaseCode(phase)}, Version ${version ?? 1}`
      ),
      size: sizeOf(answers),
      // The facts of one that is gone are those its project started with.
      ...(!isGone &&
        Object.values(planned).some((value) => value !== undefined) && {
          planned,
        }),
      parts: partsOf(bom),
      cost: partsCostOf(bom),
    })
  }

  return machines
}

// The same as the list the last table of P6.1 follows (server/phases/given-lists.ts): a
// draft has a row for each that the approved work still names.
export async function finishedMachineList(
  database: Reader,
  projectId: string
): Promise<Required<GivenList>> {
  const [source] = await database
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))

  const machines = source ? await finishedMachinesOf(database, source) : []

  return {
    rows: machines.map(({ id, name, size }) => ({
      machine: id,
      name,
      length: size.length ?? null,
      width: size.width ?? null,
      height: size.height ?? null,
      dryMass: size.dryMass ?? null,
    })),
    follows: machines.flatMap(({ id, isGone }) => (isGone ? [] : [id])),
  }
}
