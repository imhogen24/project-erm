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

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { RecordForm } from "@imhogen/ui/components/record-form"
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
import { RefreshedRecordForm } from "./refreshed-record-form"

export const SCREEN_AI_BOX_ID = "screen-ai-suggestions"

export const CHECK_AI_ID = "screen-check-with-ai"

// Reading the page again can bring what was there before the check, or nothing.
const READ_AGAIN_AFTER = 4000

const MOST_READS = 5

// "lost" for what may be tried again as it is.
type DismissAnswer = DismissScreenAiResult | { status: "lost"; message: string }

type AcceptAnswer = AcceptScreenAiResult | { status: "lost"; message: string }

type SuggestionInput = {
  projectId: string
  toolId: string
  suggestionId: string
  expectedUpdatedAt: string | null
}

// The record whose answers are on the sheet, none before the first save.
type SheetRecord = { recordId?: string; updatedAt?: string }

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
  sheet: SheetRecord
  // What the sheet begins with again once a suggestion was accepted.
  accepted?: Accepted
}

type Accepted = {
  times: number
  values: ScreenValues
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
  recordId,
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
  recordId?: string
  // When the answers the page read were saved.
  updatedAt?: string
  dismiss: (input: SuggestionInput) => Promise<DismissScreenAiResult>
  accept: (input: SuggestionInput) => Promise<AcceptScreenAiResult>
  children: ReactNode
}) {
  const router = useRouter()
  const [opened, setOpened] = useState({ values: read, updatedAt })
  // The page may be read again and find what somebody else saved, while the form keeps its
  // answers. So the form is told only of its own saves, and the server refuses to put an
  // older sheet over theirs.
  const [sheet, setSheet] = useState<SheetRecord>({ recordId, updatedAt })
  const [typed, setTyped] = useState<ScreenValues>()
  // Gone from the box before the page was read again.
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set())
  const movesFocus = useRef(false)
  const [accepted, setAccepted] = useState<Accepted>()
  const [isAccepting, setIsAccepting] = useState(false)
  const nextFocus = useRef<readonly string[]>([])
  // The entries there were before a check that found something, until the new ones come.
  // Each check has an object of its own, so the reading begins anew with it.
  const [awaited, setAwaited] = useState<{ entries: string }>()
  const savedAt = useRef(updatedAt)
  const [wasWriting, setWasWriting] = useState(isWriting)

  // A sheet that opens again on the same page, such as after its phase was given back,
  // begins with what the page read then, as the form does.
  if (wasWriting !== isWriting) {
    setWasWriting(isWriting)
    setOpened({ values: read, updatedAt })
    setSheet({ recordId, updatedAt })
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

  if (awaited !== undefined && awaited.entries !== waiting) {
    setAwaited(undefined)
  }

  // A check that found something stored new entries, so the page is read until they come.
  useEffect(() => {
    if (awaited === undefined) {
      return
    }

    let reads = 0

    const timer = setInterval(() => {
      reads += 1
      router.refresh()

      if (reads === MOST_READS) {
        clearInterval(timer)
      }
    }, READ_AGAIN_AFTER)

    return () => clearInterval(timer)
  }, [awaited, router])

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

  // Only the server knows what a note of the app says now, since it may look at other
  // screens. It is the one kind of note without a quote.
  const hasAppNote = stored.some(
    (entry) => entry.entryKind === "note" && entry.quote === ""
  )

  const onSaved = useCallback<NonNullable<RecordFormProps["onSaved"]>>(
    (record) => {
      savedAt.current = record.updatedAt
      setSheet(record)

      if (hasAppNote) {
        router.refresh()
      }
    },
    [hasAppNote, router]
  )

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
      setSheet((before) => ({ ...before, updatedAt: at }))
      setTaken((before) => new Set([...before, suggestionId]))
      setAccepted((before) => ({
        times: (before?.times ?? 0) + 1,
        values: now,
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
      setAwaited(moves ? { entries: waiting } : undefined)
      router.refresh()
    },
    dismiss: async (suggestionId) => {
      // The server looks at what is saved to know what the warning says now.
      if (!(await saveAll())) {
        return { status: "lost", message: screenCheckMessages.notSaved }
      }

      return dismissOnServer({
        projectId,
        toolId: tool.id,
        suggestionId,
        expectedUpdatedAt: savedAt.current ?? null,
      })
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
    sheet,
    accepted,
  }

  return <ScreenAiContext value={shared}>{children}</ScreenAiContext>
}

// The record form, which tells the box what is typed. It keeps the answers it began with,
// so a new one takes its place once a suggestion was accepted. A screen without Check with
// AI, such as a thesis chapter, has the form that takes over what a refresh brings.
export function ScreenRecordForm(props: RecordFormProps) {
  const ai = useScreenAi()

  if (!ai) {
    return <RefreshedRecordForm {...props} />
  }

  const accepted = props.canWrite ? ai.accepted : undefined

  return (
    <RecordForm
      key={accepted?.times ?? 0}
      {...props}
      {...ai.form}
      {...(props.canWrite && ai.sheet)}
      {...(accepted && {
        // SAFETY: the server checked these against the tool's definition as it saved them.
        values: accepted.values as FormValues,
      })}
    />
  )
}
