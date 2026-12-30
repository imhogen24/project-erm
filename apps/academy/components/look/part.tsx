import { headers } from "next/headers"
import type { ReactNode } from "react"

import { LatePart } from "@/components/look/late-part"

// How long a page waits for its parts before it is sent without them.
const PATIENCE_MS = 150

// Whether the app itself asks for the page, after a press on a link, and not the browser for
// a new document. React starts on a document only when all of it is there (WholePage), so
// with a late part the whole page would answer no click until that part came.
const isAskedByApp = async () =>
  (await headers()).get("sec-fetch-dest") === "empty"

async function takesLong(part: Promise<ReactNode>) {
  const { promise: isOver, resolve } = Promise.withResolvers<boolean>()
  const timer = setTimeout(resolve, PATIENCE_MS, true)

  try {
    return await Promise.race([part.then(() => false), isOver])
  } finally {
    clearTimeout(timer)
  }
}

type Part = { ghost?: ReactNode; read: () => Promise<ReactNode> }

// `LookPart` for a page that was asked for in one way or the other.
export async function partOf({
  ghost,
  read,
  isByApp,
}: Part & { isByApp: boolean }) {
  const part = read()
  const isLate = isByApp && (await takesLong(part))

  return (
    <LatePart isLate={isLate} ghost={ghost}>
      {isLate ? <Later part={part} /> : await part}
    </LatePart>
  )
}

const Later = ({ part }: { part: Promise<ReactNode> }) => part

// A part of a page that may take longer to read than what stands around it. Most are read in
// a moment and sent with the page, so nothing moves. For one that is not, a page opened from
// inside the app is sent with `ghost` in its place, and one the browser loads waits for it.
// What the person may see is asked by the page, before this.
export const LookPart = async (part: Part) =>
  partOf({ ...part, isByApp: await isAskedByApp() })
