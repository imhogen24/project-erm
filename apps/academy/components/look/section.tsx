import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A heading of one or two short sentences: the first in full ink, the second under it in
// grey.
export function LookHeading({
  as: Level = "h2",
  id,
  second,
  className,
  children,
}: {
  as?: "h1" | "h2"
  id?: string
  second?: string
  className?: string
  children: ReactNode
}) {
  return (
    <Level
      id={id}
      className={cn(Level === "h1" ? "look-title" : "look-heading", className)}
    >
      {children}
      {second && (
        <>
          {" "}
          <span className="look-second">{second}</span>
        </>
      )}
    </Level>
  )
}

// One idea of a page: its heading over a frame, with much empty space around both. A
// link to its ID stops with that space above the heading, clear of the top bar.
export function LookSection({
  id,
  heading,
  second,
  children,
}: {
  id: string
  heading: string
  second?: string
  children: ReactNode
}) {
  const headingId = `${id}-heading`

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="look-width look-section"
    >
      <div className="look-text pb-(--look-heading-gap)">
        <LookHeading id={headingId} second={second}>
          {heading}
        </LookHeading>
      </div>
      {children}
    </section>
  )
}
