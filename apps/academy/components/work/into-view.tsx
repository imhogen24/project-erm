"use client"

import { useEffect, useRef, type ReactNode } from "react"

// Brings what a link on the same page picked into view, when it is below the window, as
// under the cards on a phone. The focus stays on the link. `of` names what is picked.
export function IntoView({
  of,
  children,
}: {
  of: number
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const last = useRef(of)

  useEffect(() => {
    if (last.current === of) {
      return
    }

    last.current = of

    const top = box.current?.getBoundingClientRect().top ?? 0

    if (top > window.innerHeight * 0.75) {
      box.current?.scrollIntoView({ block: "start" })
    }
  }, [of])

  return (
    <div ref={box} className="scroll-mt-6">
      {children}
    </div>
  )
}
