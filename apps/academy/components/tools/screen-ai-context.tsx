"use client"

import type { FormValues } from "@imhogen/engine/fields/values"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { useRouter } from "next/navigation"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"

import { saveAll, useHasUnsaved } from "@imhogen/ui/components/leave-guard"
import { RecordForm } from "@imhogen/ui/components/record-form"
import { draftScope, useIsDeciding } from "@/components/ai/draft-focus"
import {
  screenCheckMessages,
  type AcceptScreenAiResult,
  type DismissScreenAiResult,
  type ShownScreenAiEntry,
  type StoredScreenAiEntry,
} from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { reconcileScreenAi } from "@/lib/ai-warnings"
import type { Around } from "@/lib/live-values"
import { givenIds, typedValues, type ScreenValues } from "@/lib/typed-values"

import { focusSoon, focusWarningPlace } from "./focus-place"

export const SCREEN_AI_BOX_ID = "screen-ai-suggestions"

export const CHECK_AI_ID = "screen-check-with-ai"

// "lost" for what may be tried again as it is.
type DismissAnswer = DismissScreenAiResult | { status: "lost"; message: string }

type AcceptAnswer = AcceptScreenAiResult | { status: "lost"; message: string }

type SuggestionInput = {
  projectId: string
  toolId: string
  suggestionId: string
}

type RecordFormProps = ComponentProps<typeof RecordForm>

type ScreenAi = {
  mayDecide: boolean
  entries: ShownScreenAiEntry[]
  focusPlace: (entry: ShownScreenAiEntry) => void
  // Reads the page again. With `movesFocus` the keyboard then goes on to the box.
  readAgain: (movesFocus: boolean) => void
  dismiss: (id: string) => Promise<DismissAnswer>
  takeAway: (id: string) => void
  // Puts its values on the sheet, then the focus on the first of `next` that is there.
  accept: (id: string, next: readonly string[]) => Promise<AcceptAnswer>
  // When what is on the page was saved last, null for a screen with no record yet.
  savedAt: () => string | null
  form: Pick<RecordFormProps, "onValuesChange" | "onSaved" | "working">
  // What the sheet begins with again once a suggestion was accepted.
  accepted?: Accepted
  // The sheet takes over what somebody else saved, and the box with it.
  startAgain: (values: ScreenValues, updatedAt: string) => void
}

type Accepted = {
  times: number
  values: ScreenValues
  updatedAt: string
}

const ScreenAiContext = createContext<ScreenAi | null>(null)

export const useScreenAi = () => useContext(ScreenAiContext)

// What the button Check with AI in the top bar, the box AI suggestions and the form of a
// screen share: the box follows what is typed.
export function ScreenAiProvider({
  projectId,
  tool,
  around,
  values: read,
  stored,
  isWriting,
  mayDecide,
  updatedAt,
  dismiss: dismissOnServer,
  accept: acceptOnServer,
  children,
}: {
  projectId: string
  tool: ToolDefinition
  around: Around
  // The answers as the page read them.
  values: ScreenValues
  stored: StoredScreenAiEntry[]
  // Whether the person types here. The form then keeps the answers it began with.
  isWriting: boolean
  mayDecide: boolean
  // When the answers the page read were saved.
  updatedAt?: string
  dismiss: (input: SuggestionInput) => Promise<DismissScreenAiResult>
  accept: (
    input: SuggestionInput & { expectedUpdatedAt: string | null }
  ) => Promise<AcceptScreenAiResult>
  children: ReactNode
}) {
  const router = useRouter()
  const [opened, setOpened] = useState({ values: read, updatedAt })
  const [typed, setTyped] = useState<ScreenValues>()
  // Gone from the box before the page was read again.
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set())
  const movesFocus = useRef(false)
  const [accepted, setAccepted] = useState<Accepted>()
  const [isAccepting, setIsAccepting] = useState(false)
  const nextFocus = useRef<readonly string[]>([])
  const savedAt = useRef(updatedAt)
  const [wasWriting, setWasWriting] = useState(isWriting)

  // A sheet that opens again on the same page, such as after its phase was given back,
  // begins with what the page read then, as the form does.
  if (wasWriting !== isWriting) {
    setWasWriting(isWriting)
    setOpened({ values: read, updatedAt })
    setTyped(undefined)
    setAccepted(undefined)
  }

  useEffect(() => {
    savedAt.current = opened.updatedAt
  }, [opened])

  // The form is a new one by now, with the box in it.
  useEffect(() => {
    if (accepted) {
      focusSoon(nextFocus.current)
    }
  }, [accepted])

  const values = useMemo(
    () => (isWriting ? typedValues(tool, read, typed ?? opened.values) : read),
    [isWriting, tool, read, typed, opened]
  )

  const resolved = useMemo(() => screenAiCheckOf(tool.id), [tool.id])

  const entries = useMemo(
    () =>
      resolved
        ? reconcileScreenAi({
            resolved,
            tool,
            values,
            around,
            stored: stored.filter(({ id }) => !taken.has(id)),
          })
        : [],
    [resolved, tool, values, around, stored, taken]
  )

  const waiting = stored.map(({ id }) => id).join()

  // A check stores its entries anew, so the page that shows them has other IDs.
  useEffect(() => {
    if (movesFocus.current) {
      movesFocus.current = false
      focusSoon([SCREEN_AI_BOX_ID, CHECK_AI_ID])
    }
  }, [waiting])

  const onValuesChange = useCallback<
    NonNullable<RecordFormProps["onValuesChange"]>
  >((held, given) => setTyped(givenIds(held, given)), [])

  const onSaved = useCallback<NonNullable<RecordFormProps["onSaved"]>>(
    (record) => {
      savedAt.current = record.updatedAt
    },
    []
  )

  const startAgain = useCallback<ScreenAi["startAgain"]>((values, at) => {
    savedAt.current = at
    setOpened({ values, updatedAt: at })
    setTyped(undefined)
    setAccepted(undefined)
  }, [])

  async function acceptSaved(
    suggestionId: string,
    next: readonly string[]
  ): Promise<AcceptAnswer> {
    if (!(await saveAll())) {
      return { status: "lost", message: screenCheckMessages.notSaved }
    }

    const result = await acceptOnServer({
      projectId,
      toolId: tool.id,
      suggestionId,
      expectedUpdatedAt: savedAt.current ?? null,
    })

    if (result.status === "saved") {
      const { values: now, updatedAt: at } = result

      savedAt.current = at
      nextFocus.current = next
      setTyped(now)
      setTaken((before) => new Set([...before, suggestionId]))
      setAccepted((before) => ({
        times: (before?.times ?? 0) + 1,
        values: now,
        updatedAt: at,
      }))
      router.refresh()
    }

    return result
  }

  const shared: ScreenAi = {
    mayDecide,
    entries,
    focusPlace: (entry) =>
      focusWarningPlace(
        entry.place,
        tool,
        values,
        entry.entryKind === "warning" ? undefined : entry.item
      ),
    readAgain: (moves) => {
      movesFocus.current = moves
      router.refresh()
    },
    dismiss: async (suggestionId) => {
      // The server looks at what is saved to know what the warning says now.
      if (!(await saveAll())) {
        return { status: "lost", message: screenCheckMessages.notSaved }
      }

      return dismissOnServer({ projectId, toolId: tool.id, suggestionId })
    },
    takeAway: (id) => {
      setTaken((before) => new Set([...before, id]))
      router.refresh()
    },
    accept: (id, next) => {
      setIsAccepting(true)

      return acceptSaved(id, next).finally(() => setIsAccepting(false))
    },
    savedAt: () => savedAt.current ?? null,
    form: { onValuesChange, onSaved, working: isAccepting },
    accepted,
    startAgain,
  }

  return <ScreenAiContext value={shared}>{children}</ScreenAiContext>
}

// The record form, which tells the box what is typed, locks itself while an AI suggestion
// is decided (`working`), and keeps track of the revisions this form saved itself. It
// starts anew once a screen-AI suggestion is accepted, or, together with the box, when a
// refresh brings an updatedAt this form did not save while nothing is unsaved; while edits are unsaved it
// keeps passing the old updatedAt so the next save is refused as stale instead of
// overwriting another student's edits.
export function ScreenRecordForm(props: RecordFormProps) {
  const ai = useScreenAi()
  const isUnsaved = useHasUnsaved()

  const isDecidingDraft = useIsDeciding(
    draftScope(props.projectId, props.tool.id)
  )

  const { canWrite, save, updatedAt, values } = props
  const startAgain = ai?.startAgain
  const accepted = canWrite ? ai?.accepted : undefined

  const [revision, setRevision] = useState(0)
  const [heldUpdatedAt, setHeldUpdatedAt] = useState(updatedAt)
  const [wasWriting, setWasWriting] = useState(canWrite)
  const [lastAccepted, setLastAccepted] = useState(accepted)
  const [useAccepted, setUseAccepted] = useState(Boolean(accepted))

  const ownSaved = useRef(new Set<string>(updatedAt ? [updatedAt] : []))
  const seenAt = useRef(updatedAt)
  const unsavedRef = useRef(isUnsaved)
  const savingRef = useRef(false)
  const staleRef = useRef(false)

  if (wasWriting !== canWrite) {
    setWasWriting(canWrite)
    setHeldUpdatedAt(updatedAt)
  }

  if (accepted !== lastAccepted) {
    setLastAccepted(accepted)
    setUseAccepted(Boolean(accepted))

    if (accepted?.updatedAt) {
      setHeldUpdatedAt(accepted.updatedAt)
    }
  }

  useEffect(() => {
    unsavedRef.current = isUnsaved
  }, [isUnsaved])

  // Record the timestamp of an accepted screen-AI suggestion as our own so the following
  // router.refresh() does not remount the form a second time.
  useEffect(() => {
    if (accepted?.updatedAt) {
      ownSaved.current.add(accepted.updatedAt)
    }
  }, [accepted?.updatedAt])

  useEffect(() => {
    if (!canWrite || updatedAt === seenAt.current) {
      return
    }

    seenAt.current = updatedAt

    if (updatedAt !== undefined && ownSaved.current.has(updatedAt)) {
      setHeldUpdatedAt(updatedAt)

      return
    }

    if (
      updatedAt !== undefined &&
      !unsavedRef.current &&
      !savingRef.current &&
      !staleRef.current
    ) {
      ownSaved.current.add(updatedAt)
      setHeldUpdatedAt(updatedAt)
      setUseAccepted(false)
      setRevision((count) => count + 1)
      startAgain?.(values, updatedAt)
    }
  }, [canWrite, startAgain, updatedAt, values])

  const wrappedSave = useCallback<RecordFormProps["save"]>(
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
      {...ai?.form}
      working={Boolean(ai?.form.working || isDecidingDraft)}
      key={
        canWrite
          ? `write-${accepted?.times ?? 0}-${revision}`
          : (updatedAt ?? "empty")
      }
      updatedAt={
        canWrite
          ? useAccepted && accepted
            ? accepted.updatedAt
            : heldUpdatedAt
          : updatedAt
      }
      save={canWrite ? wrappedSave : save}
      {...(useAccepted &&
        accepted && {
          // SAFETY: the server checked these against the tool's definition as it saved them.
          values: accepted.values as FormValues,
        })}
    />
  )
}
