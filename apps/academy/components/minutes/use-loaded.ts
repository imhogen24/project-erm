"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import type { Answer } from "@/lib/minutes/shown"
import { NOT_LOADED } from "@/lib/minutes/words"

// What the panel reads from the server as it opens, and again on `reload`. While it is
// read again, what was there stays.
export function useLoaded<Found>(load: () => Promise<Answer<Found>>) {
  const [answer, setAnswer] = useState<Answer<Found> & { time: number }>()
  const [time, setTime] = useState(0)
  const ask = useRef(load)

  useEffect(() => {
    ask.current = load
  })

  useEffect(() => {
    let isHere = true

    // A lost connection throws.
    void ask
      .current()
      .catch((): Answer<Found> => ({ status: "refused", message: NOT_LOADED }))
      .then((next) => {
        if (isHere) {
          setAnswer({ ...next, time })
        }
      })

    return () => {
      isHere = false
    }
  }, [time])

  const reload = useCallback(() => setTime((was) => was + 1), [])

  return { answer, reload }
}
