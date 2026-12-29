"use client"

import { useCallback, useMemo, useRef, useState } from "react"

import type { OwnStandards, StandardsPlace } from "@/lib/own-standards"
import { ownStandardsAction } from "@/lib/standard-actions"

type Read = { workspaceId: string } & Pick<OwnStandards, "state" | "entries">

// The open page's own entries, kept in one place for the panel and for Search, which each
// read them again as they open. Those read before stay meanwhile. On a page of another
// workspace, or of none, they are gone at once, and an answer that was overtaken is
// dropped.
export function useOwnStandards() {
  const [here, setHere] = useState<StandardsPlace>()
  const [last, setLast] = useState<Read>()
  const asked = useRef(0)

  const read = useCallback(() => {
    if (here === undefined) {
      return
    }

    asked.current += 1

    const mine = asked.current
    const { workspaceId, projectId } = here

    setLast((kept) => ({
      workspaceId,
      state: "reading",
      entries: kept?.workspaceId === workspaceId ? kept.entries : [],
    }))

    void ownStandardsAction(
      projectId === undefined ? { workspaceId } : { projectId }
    )
      // A lost connection throws.
      .catch(() => undefined)
      .then((answer) => {
        if (mine === asked.current) {
          setLast(
            answer
              ? { workspaceId, state: "found", entries: answer.entries }
              : { workspaceId, state: "failed", entries: [] }
          )
        }
      })
  }, [here])

  const own = useMemo<OwnStandards | undefined>(() => {
    if (here === undefined) {
      return undefined
    }

    const { state, entries } =
      last?.workspaceId === here.workspaceId
        ? last
        : { state: "reading" as const, entries: [] }

    return { name: here.name, state, entries }
  }, [here, last])

  return { here, setHere, own, read }
}
