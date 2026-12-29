"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react"

import { useHasUnsaved } from "@imhogen/ui/components/leave-guard"
import { RecordForm } from "@imhogen/ui/components/record-form"
import { draftScope, useIsDeciding } from "@/components/ai/draft-focus"

type RecordFormProps = ComponentProps<typeof RecordForm>

// The record form of a screen outside ScreenAiProvider. An accepted section of a chapter
// comes with a refresh, so the form starts anew when one brings a save that is not its own
// and nothing is unsaved. While something is unsaved it keeps the old updatedAt, so the
// next save is refused as stale instead of replacing another student's answers. It is
// locked while a drafted section is decided.
export function RefreshedRecordForm(props: RecordFormProps) {
  const { canWrite, save, updatedAt } = props
  const isUnsaved = useHasUnsaved()
  const isDeciding = useIsDeciding(draftScope(props.projectId, props.tool.id))

  const [revision, setRevision] = useState(0)
  const [heldUpdatedAt, setHeldUpdatedAt] = useState(updatedAt)
  const [wasWriting, setWasWriting] = useState(canWrite)

  const ownSaved = useRef(new Set<string>(updatedAt ? [updatedAt] : []))
  const seenAt = useRef(updatedAt)
  const unsavedRef = useRef(isUnsaved)
  const savingRef = useRef(false)
  const staleRef = useRef(false)

  if (wasWriting !== canWrite) {
    setWasWriting(canWrite)
    setHeldUpdatedAt(updatedAt)
  }

  useEffect(() => {
    unsavedRef.current = isUnsaved
  }, [isUnsaved])

  useEffect(() => {
    if (!canWrite || updatedAt === seenAt.current) {
      return
    }

    seenAt.current = updatedAt

    if (updatedAt === undefined) {
      return
    }

    if (ownSaved.current.has(updatedAt)) {
      setHeldUpdatedAt(updatedAt)

      return
    }

    if (!unsavedRef.current && !savingRef.current && !staleRef.current) {
      ownSaved.current.add(updatedAt)
      setHeldUpdatedAt(updatedAt)
      setRevision((count) => count + 1)
    }
  }, [canWrite, updatedAt])

  const trackedSave = useCallback<RecordFormProps["save"]>(
    async (input) => {
      savingRef.current = true

      try {
        const result = await save(input)

        if (result.status === "stale") {
          staleRef.current = true
        } else if (
          (result.status === "done" || result.status === "invalid") &&
          result.updatedAt
        ) {
          ownSaved.current.add(result.updatedAt)
          setHeldUpdatedAt(result.updatedAt)
        }

        return result
      } finally {
        savingRef.current = false
      }
    },
    [save]
  )

  return (
    <RecordForm
      {...props}
      working={isDeciding}
      key={canWrite ? `write-${revision}` : (updatedAt ?? "empty")}
      updatedAt={canWrite ? heldUpdatedAt : updatedAt}
      save={canWrite ? trackedSave : save}
    />
  )
}
