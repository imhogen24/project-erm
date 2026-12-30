import type { ReactNode } from "react"

import { LatePart } from "@/components/look/late-part"

// How long a page waits for its parts before it is sent without them.
const PATIENCE_MS = 150

async function takesLong(part: Promise<ReactNode>) {
  const { promise: isOver, resolve } = Promise.withResolvers<boolean>()
  const timer = setTimeout(resolve, PATIENCE_MS, true)

  try {
    return await Promise.race([part.then(() => false), isOver])
  } finally {
    clearTimeout(timer)
  }
}

// A part of a page that may take longer to read than what stands around it. Most are read in
// a moment and sent with the page, so nothing moves. For one that is not, the page is sent
// with `ghost` in its place. What the person may see is asked by the page, before this.
export async function LookPart({
  ghost,
  read,
}: {
  ghost?: ReactNode
  read: () => Promise<ReactNode>
}) {
  const part = read()
  const isLate = await takesLong(part)

  return (
    <LatePart isLate={isLate} ghost={ghost}>
      {isLate ? <Later part={part} /> : await part}
    </LatePart>
  )
}

const Later = ({ part }: { part: Promise<ReactNode> }) => part
