"use client"

import { useEffect, useReducer } from "react"

// A page that is read again, such as after something was saved, now and then stayed as it
// was: React misses that the part it waits for in a `Suspense` has come, and looks again only
// at the next change of any state. A fee that was just paid then still said "Not paid". So
// this makes one change that nobody sees, each time an answer of the server is all there.
export function Arrived() {
  const [, lookAgain] = useReducer((times: number) => times + 1, 0)

  useEffect(() => {
    const answers = new PerformanceObserver((list) => {
      if (list.getEntries().some(({ name }) => name.includes("_rsc="))) {
        lookAgain()
      }
    })

    answers.observe({ type: "resource" })

    return () => answers.disconnect()
  }, [])

  return null
}
