"use client"

import { useCallback, useRef, useState } from "react"

import { commandExtrasAction } from "@/lib/command-actions"
import type { CommandExtras } from "@/lib/command-rows"

const LOADING = "Loading minutes and downloads…"

const FAILED =
  "Minutes and downloads could not be loaded. Close the menu and open it again."

const none: CommandExtras = { minutes: [], records: [] }

type Read = { projectId: string; extras: CommandExtras; notice?: string }

// The minutes and records of the project that is open, read again on each `read`. An
// answer that was overtaken, or that is for a project the person has left, is dropped.
export function useCommandExtras(projectId: string | undefined) {
  const [last, setLast] = useState<Read>()
  const asked = useRef(0)

  const read = useCallback(() => {
    if (projectId === undefined) {
      return
    }

    asked.current += 1

    const mine = asked.current

    setLast({ projectId, extras: none, notice: LOADING })

    void commandExtrasAction({ projectId })
      // A lost connection throws.
      .catch(() => undefined)
      .then((answer) => {
        if (mine === asked.current) {
          setLast(
            answer?.status === "found"
              ? { projectId, extras: answer.found }
              : { projectId, extras: none, notice: FAILED }
          )
        }
      })
  }, [projectId])

  const isHere = last !== undefined && last.projectId === projectId

  return {
    extras: isHere ? last.extras : none,
    notice: isHere ? last.notice : undefined,
    read,
  }
}
