"use client"

import { Suspense, useLayoutEffect, useState, type ReactNode } from "react"

function Read({ tell }: { tell: () => void }) {
  useLayoutEffect(tell, [tell])

  return null
}

// What `LookPart` draws. A part that comes late stands in a `Suspense` only until it was read
// once, and one that was there with the page never does. A save answers with the page as it
// is now, and an answer that comes into a `Suspense` is sometimes never shown: the old page
// stays, with its buttons off (one in three on Calendar).
export function LatePart({
  isLate,
  ghost,
  children,
}: {
  isLate: boolean
  ghost?: ReactNode
  children: ReactNode
}) {
  const [isRead, setIsRead] = useState(!isLate)
  const [tell] = useState(() => () => setIsRead(true))

  if (isRead) {
    return children
  }

  return (
    <Suspense fallback={ghost}>
      {children}
      <Read tell={tell} />
    </Suspense>
  )
}
