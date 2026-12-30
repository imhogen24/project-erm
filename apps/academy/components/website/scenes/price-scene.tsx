import type { CSSProperties } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import { LookScene } from "@/components/look/scene"
import { closingFees, ghsText } from "@/lib/closing-fee"
import { DEMO_TRACK } from "@/lib/demo-project"
import { routes } from "@/lib/project-routes"

const { phases } = routes[DEMO_TRACK]

const free = phases.slice(0, -1)

const last = phases.at(-1)!

// SAFETY: React hands a custom property to the DOM untouched; CSSProperties only leaves it
// out of its list of known names.
const numbered = (name: "--at" | "--noughts", value: number) =>
  ({ [name]: value }) as CSSProperties

function Figure({ children }: { children: number }) {
  return (
    <p className="price-figure" data-figure={children}>
      {children}
    </p>
  )
}

function Words({ phase, text }: { phase: string; text: string }) {
  return (
    <p className="price-words look-small">
      <span className="look-name block">{phase}</span>
      <span>{text}</span>
    </p>
  )
}

// What Academy costs, as one line of figures: a nought for every phase of a route, and the
// closing fee at the last one. The largest type of the website.
export function PriceScene({
  isShort = false,
  className,
}: {
  // Without the names of the phases, where it is small.
  isShort?: boolean
  className?: string
}) {
  const fee = ghsText(closingFees.project)

  return (
    <LookScene
      says={`Every phase before the last one costs nothing. With the last one, ${last.name}, your team pays ${fee}, once for the project.`}
      className={cn("price", isShort && "price-short", className)}
    >
      <div className="price-line" style={numbered("--noughts", free.length)}>
        {free.map(({ number, name }, index) => (
          <div
            key={number}
            className="price-part"
            style={numbered("--at", index)}
          >
            <Figure>{0}</Figure>
            <Words phase={`P${number}`} text={name} />
          </div>
        ))}
        <div
          className="price-part price-fee"
          style={numbered("--at", free.length)}
        >
          <Figure>{closingFees.project}</Figure>
          <Words
            phase={`P${last.number} ${last.name}`}
            text={`${fee}, once per project`}
          />
        </div>
      </div>
    </LookScene>
  )
}
