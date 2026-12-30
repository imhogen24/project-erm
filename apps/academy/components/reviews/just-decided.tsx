"use client"

import { useEffect, useState } from "react"

import { RingSign } from "@/components/look/state"
import { shownStateOf, type StateOf } from "@/lib/states"

// The small moment of a decision: the supervisor lands on Phases to review, and the ring of
// what they just decided closes there, once, while they look at it. It is kept only for this
// one arrival, never stored: on a page that is loaded again the ring is simply closed.

type Decision = StateOf<"decision">

type Decided = {
  projectId: string
  workbook: string
  // The phase, such as "P1 Brief and specifications".
  title: string
  decision: Decision
}

let justDecided: Decided | undefined

type Result = { status: string }

// Remembers what was decided once the server has it.
export async function remembering<Saved extends Result>(
  decided: Decided,
  run: () => Promise<Saved>
) {
  const result = await run()

  if (result.status === "saved") {
    justDecided = decided
  }

  return result
}

// So long the ring stands as it was, for the eye to find it before it closes.
const SEEN_AFTER = 240

const isStill = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

function ClosingRing({ decision }: { decision: Decision }) {
  const [isClosed, setIsClosed] = useState(isStill)

  useEffect(() => {
    const timer = setTimeout(() => setIsClosed(true), SEEN_AFTER)

    return () => clearTimeout(timer)
  }, [])

  return (
    <RingSign
      ring={isClosed ? shownStateOf("decision", decision).ring : "waiting"}
    />
  )
}

// A decision in the list, with its word.
export function DecisionState({
  projectId,
  workbook,
  decision,
  isNewest,
}: Omit<Decided, "title"> & {
  // The last one of this phase: an older one was closed long ago.
  isNewest: boolean
}) {
  const [isNew] = useState(
    () =>
      isNewest &&
      justDecided?.projectId === projectId &&
      justDecided.workbook === workbook
  )

  const { ring, word } = shownStateOf("decision", decision)

  return (
    <span className="look-state">
      {isNew ? <ClosingRing decision={decision} /> : <RingSign ring={ring} />}
      <span className="min-w-0">{word}</span>
    </span>
  )
}

// The same in the head of the page, as the list of what was decided is often under the
// fold. It goes when the person moves on.
export function JustDecided() {
  const [decided] = useState(() => justDecided)

  useEffect(
    () => () => {
      justDecided = undefined
    },
    []
  )

  return (
    <span role="status">
      {decided && (
        <span className="look-state" data-just-decided>
          <ClosingRing decision={decided.decision} />
          <span className="min-w-0">
            {decided.title}, {shownStateOf("decision", decided.decision).word}
          </span>
        </span>
      )}
    </span>
  )
}
