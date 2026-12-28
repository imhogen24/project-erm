import type { JsonObject } from "@/db/schema"
import type { GateWork } from "@/lib/gate"
import type { PartState } from "@/lib/parts-list"
import {
  placedMachinesOf,
  sizeText,
  type MachineSize,
} from "@/lib/placed-machines"
import { numberText } from "@/lib/project-limits"

// What a finished custom machine sends back to the process project it was started from,
// and how that is said. Pure functions; server/linked/finished-machines.ts reads it.

export type FinishedMachine = {
  // Such as EQ-02.
  id: string
  name: string
  // The approved work of the process project names it no more.
  isGone: boolean
  project: { id: string; title: string; code: string }
  // The day of its final approval.
  finishedAt?: Date
  // The approved work it is read from: "P3, Version 1".
  takenFrom: string[]
  size: MachineSize
  // What the process project's approved work says of it now. Nothing for one that is
  // gone, or on a route without datasheets.
  planned?: MachineSize
  parts: PartState[]
  // In GHS.
  cost?: number
}

// The same as the page shows it to somebody on the process project.
export type FinishedView = Omit<FinishedMachine, "project"> & {
  project: {
    title: string
    code: string
    // Only for someone with a role on it.
    path?: string
  }
  // Where it is in the layout, in words.
  layoutState: string
}

type Named = Pick<FinishedMachine, "id" | "name">

export const machineTitle = ({ id, name }: Named) => `${id} ${name}`

export const SIZE_ROWS = [
  { key: "length", label: "Length (mm)" },
  { key: "width", label: "Width (mm)" },
  { key: "height", label: "Height (mm)" },
  { key: "dryMass", label: "Dry mass (kg)" },
] as const satisfies readonly { key: keyof MachineSize; label: string }[]

// Where P6 of the process project stands. `phase` is left out while it has not opened.
// `payload` is P6.1 with the rows it shows.
export type LayoutWork = {
  phase?: { state: string; version: number }
  payload?: JsonObject
  given?: GateWork["given"]
  // A change request for it waits.
  isChangeAsked: boolean
}

export const rowOnLayout = ({ payload, given }: LayoutWork, id: string) =>
  placedMachinesOf(payload, given).find((row) => row.id === id)

// Where the machine is in the layout. The first that fits counts.
export function layoutStateOf(
  { id, isGone }: Pick<FinishedMachine, "id" | "isGone">,
  layout: LayoutWork
): string {
  const { phase, isChangeAsked } = layout
  const row = rowOnLayout(layout, id)

  if (isGone && !row) {
    return "No longer in the plan"
  }

  if (!phase || phase.state === "skipped") {
    return "Waits for P6"
  }

  if (phase.state !== "approved") {
    return row?.isComplete ? "In the open layout" : "Not placed yet"
  }

  if (row) {
    return row.usesFinished
      ? `Used in Version ${phase.version}`
      : "Planned size kept"
  }

  return isChangeAsked ? "Change requested" : "Not in the layout"
}

const NOT_KNOWN = "-"

// "EQ-02 … is finished (IGA-2026-018). It measures … Planned: …"
export function changeSentences({
  project,
  size,
  planned,
  ...machine
}: Pick<
  FinishedMachine,
  "id" | "name" | "project" | "size" | "planned"
>): string {
  const mass = size.dryMass === undefined ? NOT_KNOWN : numberText(size.dryMass)

  const before = planned && sizeText(planned)

  return [
    `${machineTitle(machine)} is finished (${project.code}).`,
    `It measures ${sizeText(size) ?? NOT_KNOWN} mm and weighs ${mass} kg.`,
    ...(before ? [`Planned: ${before} mm.`] : []),
  ].join(" ")
}

const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`

// As many as fit, then how many more there are. A request is never too long to be made.
function fitted(
  parts: readonly string[],
  separator: string,
  most: number
): string {
  const whole = parts.join(separator)

  if (whole.length <= most) {
    return whole
  }

  for (let count = parts.length - 1; count > 0; count--) {
    const text = `${parts.slice(0, count).join(separator)}${separator}And ${parts.length - count} more.`

    if (text.length <= most) {
      return text
    }
  }

  return `${whole.slice(0, most - 1)}…`
}

// The change request for these machines, within what its fields take.
export function changeRequestFor(
  machines: readonly Parameters<typeof changeSentences>[0][],
  {
    project,
    mostText,
    mostIds,
  }: {
    project: string
    mostText: number
    mostIds: number
  }
) {
  const ids = machines.map(({ id }) => id)

  return {
    title: `${listed(ids)} ${ids.length === 1 ? "is" : "are"} finished: change P6 of ${project}?`,
    reason: fitted(machines.map(changeSentences), " ", mostText),
    affectedIds: fitted(ids, ", ", mostIds),
  }
}
