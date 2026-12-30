import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import {
  shownStateOf,
  type Ring,
  type StateKind,
  type StateOf,
} from "@/lib/states"

// The sign of every state in Academy. A ring stands open while somebody else must still act,
// and is closed once the thing is settled: a dot while nobody began, a slice while somebody
// works, full inside with a gap for the supervisor to close, turned back on itself when it
// must be put right, solid with a tick or a keyhole at the end. The forms alone tell them
// apart.
//
// Every ring has all the parts, and app/look-family.css shows those of its state. So when a
// state changes, wherever it stands on the page, the ring that is there turns into the next.
export function RingSign({
  ring,
  className,
}: {
  ring: Ring
  className?: string
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 14 14"
      data-ring={ring}
      className={cn("look-ring", className)}
    >
      <circle className="look-ring-edge" cx="7" cy="7" r="6" pathLength="100" />
      <circle
        className="look-ring-part"
        cx="7"
        cy="7"
        r="1.9"
        pathLength="100"
      />
      <circle className="look-ring-dot" cx="7" cy="7" r="1.5" />
      <circle className="look-ring-disc" cx="7" cy="7" r="6.75" />
      <path className="look-ring-tick" d="M4.1 7.3 6.1 9.3 10 5" />
      <path
        className="look-ring-key"
        d="M7 3.9a1.6 1.6 0 0 0-.75 3.01V9.6a.75.75 0 0 0 1.5 0V6.91A1.6 1.6 0 0 0 7 3.9Z"
      />
      <path className="look-ring-line" d="M4.5 9.5 9.5 4.5" />
      <path className="look-ring-back" d="M1.1 5.4 5.1 4.3 2.2.6Z" />
    </svg>
  )
}

type Of<Kind extends StateKind> = { kind: Kind; is: StateOf<Kind> }

// The ring alone, where its word stands somewhere else in the same row.
export function StateRing<Kind extends StateKind>({
  kind,
  is,
  className,
}: Of<Kind> & { className?: string }) {
  return <RingSign ring={shownStateOf(kind, is).ring} className={className} />
}

// A state: its ring and its word, in the grey of what stands beside. `children` takes the
// place of the word where the state says more, such as both answers of a signature.
export function LookState<Kind extends StateKind>({
  kind,
  is,
  id,
  className,
  children,
}: Of<Kind> & {
  // For one that takes the focus once the button that changed it is gone.
  id?: string
  className?: string
  children?: ReactNode
}) {
  const { ring, word } = shownStateOf(kind, is)

  return (
    <span
      id={id}
      tabIndex={id === undefined ? undefined : -1}
      className={cn("look-state", className)}
    >
      <RingSign ring={ring} />
      <span className="min-w-0">{children ?? word}</span>
    </span>
  )
}
