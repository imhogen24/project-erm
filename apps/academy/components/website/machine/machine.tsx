import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import {
  machineParts,
  stopButton,
  type PartName,
} from "@/components/website/machine/parts"
import type { Surface } from "@/components/website/machine/iso"

export function Surfaces({ surfaces }: { surfaces: readonly Surface[] }) {
  return surfaces.map(({ d, tone, isLine }) => (
    <path
      key={d}
      d={d}
      className="draw"
      data-tone={isLine ? undefined : tone}
    />
  ))
}

export const order: readonly PartName[] = machineParts().map(({ name }) => name)

// The machine's parts, drawn once on a page. Everything that shows the machine uses them
// from here, so a slow phone loads them once.
export function MachineParts() {
  return (
    <svg
      aria-hidden
      width="0"
      height="0"
      className="pointer-events-none absolute"
    >
      <defs>
        <linearGradient id="machine-round" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--draw-top)" />
          <stop offset="0.5" stopColor="var(--draw-left)" />
          <stop offset="1" stopColor="var(--draw-right)" />
        </linearGradient>
        {/* The same on the light surface, whose sides have other colours. */}
        <linearGradient
          id="machine-round-light"
          className="look-light"
          x1="0"
          y1="0"
          x2="1"
          y2="1"
        >
          <stop offset="0" stopColor="var(--draw-top)" />
          <stop offset="0.5" stopColor="var(--draw-left)" />
          <stop offset="1" stopColor="var(--draw-inside)" />
        </linearGradient>
        {machineParts().map(({ name, surfaces }) => (
          <g key={name} id={`machine-${name}`}>
            <Surfaces surfaces={surfaces} />
            {name === "stop" &&
              stopButton().map(({ d }) => (
                <path key={d} d={d} className="draw" data-tone="light" />
              ))}
          </g>
        ))}
      </defs>
    </svg>
  )
}

export function MachinePart({
  name,
  className,
  move,
}: {
  name: PartName
  className?: string
  // How far it is drawn from its place.
  move?: readonly [x: number, y: number]
}) {
  return (
    <use
      href={`#machine-${name}`}
      className={className}
      transform={move && `translate(${move.join(" ")})`}
    />
  )
}

// The machine, or only some of its parts, in the order they stand behind each other.
export function Machine({
  only = order,
  classes = {},
  moves = {},
}: {
  only?: readonly PartName[]
  classes?: Partial<Record<PartName, string>>
  moves?: Partial<Record<PartName, readonly [x: number, y: number]>>
}) {
  return order.flatMap((name) =>
    only.includes(name) ? (
      <MachinePart
        key={name}
        name={name}
        className={classes[name]}
        move={moves[name]}
      />
    ) : (
      []
    )
  )
}

// The sheet a machine is drawn on. The box is in centimetres of the machine.
export function MachineSheet({
  box,
  className,
  children,
}: {
  box: readonly [x: number, y: number, width: number, height: number]
  className?: string
  children: ReactNode
}) {
  return (
    <svg
      aria-hidden
      viewBox={box.join(" ")}
      className={cn("machine", className)}
    >
      {children}
    </svg>
  )
}
