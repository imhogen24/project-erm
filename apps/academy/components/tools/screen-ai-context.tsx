"use client"

import type { FormValues } from "@imhogen/engine/fields/values"
import { useRouter } from "next/navigation"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import {
  screenCheckMessages,
  screenCheckPath,
  type AskedForScreenCheck,
} from "@/lib/ai-check"
import {
  listNextSlot,
  parseListCell,
  resolvedOptionLetters,
  rowById,
  screenSuggestionMessages,
  type JsonObject,
  type ScreenDecideResult,
  type ShownScreenSuggestion,
  type WaitingScreenSuggestions,
} from "@/lib/ai-suggestions-shown"

export const SCREEN_SUGGESTIONS_ID = "screen-ai-suggestions"

export const SCREEN_SHEET_ID = "screen-ai-sheet"

type AcceptAction = (input: {
  projectId: string
  toolId: string
  suggestionId: string
  expectedUpdatedAt: string | null
}) => Promise<ScreenDecideResult>

type WaitingAction = (input: {
  projectId: string
  toolId: string
}) => Promise<WaitingScreenSuggestions>

type RejectAction = (input: {
  projectId: string
  toolId: string
  suggestionId: string
}) => Promise<ScreenDecideResult>

export type RefusedDecision = { id: string; message: string; isStale: boolean }

type ScreenAiState = {
  projectId: string
  toolId: string
  mayAsk: boolean
  mayDecide: boolean
  whatIsSent: string
  suggestions: ShownScreenSuggestion[]
  sheetValues: FormValues
  typedValues: JsonObject
  recordId?: string
  updatedAt?: string
  sheetGeneration: number
  working: boolean
  setWorking: (working: boolean) => void
  // Why the last decision was refused.
  refused?: RefusedDecision
  setRefused: (refused?: RefusedDecision) => void
  onValues: (values: FormValues) => void
  onSaved: (record: { recordId: string; updatedAt: string }) => void
  checkWithAi: () => Promise<AskedForScreenCheck>
  accept: (
    suggestionId: string,
    nextFocusId?: string
  ) => Promise<ScreenDecideResult>
  reject: (
    suggestionId: string,
    nextFocusId?: string
  ) => Promise<ScreenDecideResult>
  focusTarget: (suggestion: ShownScreenSuggestion) => void
}

const ScreenAiContext = createContext<ScreenAiState | null>(null)

export function useScreenAi() {
  return useContext(ScreenAiContext)
}

function focusElement(element: HTMLElement | null) {
  if (!element) {
    return
  }

  element.focus({ preventScroll: true })
  // The middle of something taller than the window, such as a table on a phone, shows
  // neither its title nor the focus around it. Its start does.
  const isTall = element.offsetHeight > window.innerHeight * 0.6

  element.scrollIntoView({
    block: isTall ? "start" : "center",
    inline: "nearest",
  })
}

export function ScreenAiProvider({
  projectId,
  toolId,
  mayAsk,
  mayDecide,
  whatIsSent,
  initialSuggestions,
  initialValues,
  initialRecordId,
  initialUpdatedAt,
  waitingAction,
  acceptAction,
  rejectAction,
  children,
}: {
  projectId: string
  toolId: string
  mayAsk: boolean
  mayDecide: boolean
  whatIsSent: string
  initialSuggestions: ShownScreenSuggestion[]
  initialValues: FormValues
  initialRecordId?: string
  initialUpdatedAt?: string
  waitingAction: WaitingAction
  acceptAction: AcceptAction
  rejectAction: RejectAction
  children: ReactNode
}) {
  const router = useRouter()
  const [suggestions, setSuggestions] = useState(initialSuggestions)
  const [sheetValues, setSheetValues] = useState<FormValues>(initialValues)

  // SAFETY: FormValues holds JsonValue-compatible values from the screen form.
  const [typedValues, setTypedValues] = useState<JsonObject>(
    initialValues as JsonObject
  )

  const [recordId, setRecordId] = useState(initialRecordId)
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt)
  const [sheetGeneration, setSheetGeneration] = useState(0)
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<RefusedDecision>()
  const pendingFocus = useRef<string | undefined>(undefined)

  const latestRecord = useRef({
    recordId: initialRecordId,
    updatedAt: initialUpdatedAt,
  })

  // While the screen is closed the page shows what the server sends. Once it opens again,
  // the sheet starts from that too: what it began with before is older than what was saved
  // since. Done while drawing, so no sheet with the old answers is ever there.
  const [couldDecide, setCouldDecide] = useState(mayDecide)
  const [reopened, setReopened] = useState<typeof latestRecord.current>()

  if (couldDecide !== mayDecide) {
    setCouldDecide(mayDecide)

    if (mayDecide) {
      setSuggestions(initialSuggestions)
      setSheetValues(initialValues)
      // SAFETY: FormValues holds JsonValue-compatible values from the screen form.
      setTypedValues(initialValues as JsonObject)
      setRecordId(initialRecordId)
      setUpdatedAt(initialUpdatedAt)
      setRefused(undefined)
      setReopened({ recordId: initialRecordId, updatedAt: initialUpdatedAt })
    }
  }

  useEffect(() => {
    if (reopened) {
      latestRecord.current = reopened
    }
  }, [reopened])

  // For read-only viewers, always follow the latest server-rendered props directly.
  const shownSuggestions = mayDecide ? suggestions : initialSuggestions
  const currentSheetValues = mayDecide ? sheetValues : initialValues

  // SAFETY: FormValues holds JsonValue-compatible values from the screen form.
  const currentTypedValues = mayDecide
    ? typedValues
    : (initialValues as JsonObject)

  const currentRecordId = mayDecide ? recordId : initialRecordId
  const currentUpdatedAt = mayDecide ? updatedAt : initialUpdatedAt

  useEffect(() => {
    const target = pendingFocus.current

    if (!target) {
      return
    }

    pendingFocus.current = undefined
    requestAnimationFrame(() => {
      // The next one may be gone by now, such as a note about what just changed.
      focusElement(
        document.getElementById(target) ??
          document.getElementById(SCREEN_SUGGESTIONS_ID) ??
          document.getElementById(SCREEN_SHEET_ID)
      )
    })
  }, [suggestions, sheetGeneration])

  const onValues = useCallback((values: FormValues) => {
    // SAFETY: FormValues holds JsonValue-compatible values from the screen form.
    setTypedValues(values as JsonObject)
    // Typing may have put right what was refused. An older page stays old.
    setRefused((last) => (last?.isStale ? last : undefined))
  }, [])

  const onSaved = useCallback(
    (record: { recordId: string; updatedAt: string }) => {
      latestRecord.current = record
      setRecordId(record.recordId)
      setUpdatedAt(record.updatedAt)
    },
    []
  )

  const checkWithAi = useCallback(async (): Promise<AskedForScreenCheck> => {
    if (!(await saveAll())) {
      return { status: "refused", message: screenSuggestionMessages.notSaved }
    }

    try {
      const response = await fetch(screenCheckPath(projectId, toolId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedUpdatedAt: latestRecord.current.updatedAt ?? null,
        }),
      })

      // SAFETY: only our route answers here in AskedForScreenCheck shape.
      const answer = (await response.json()) as AskedForScreenCheck

      if (answer.status === "done" && answer.count > 0) {
        const waiting = await waitingAction({ projectId, toolId })

        if (waiting.status === "refused") {
          return waiting
        }

        setSuggestions(waiting.suggestions)
      }

      return answer
    } catch {
      return { status: "refused", message: screenCheckMessages.failed }
    }
  }, [projectId, toolId, waitingAction])

  const accept = useCallback(
    async (
      suggestionId: string,
      nextFocusId?: string
    ): Promise<ScreenDecideResult> => {
      if (!(await saveAll())) {
        return { status: "refused", message: screenSuggestionMessages.notSaved }
      }

      const result = await acceptAction({
        projectId,
        toolId,
        suggestionId,
        expectedUpdatedAt: latestRecord.current.updatedAt ?? null,
      })

      if (result.status === "saved") {
        setSuggestions(result.suggestions)

        if (result.values) {
          // SAFETY: server-returned screen payload matches FormValues for this tool.
          setSheetValues(result.values as FormValues)
          setTypedValues(result.values)
        }

        if (result.recordId && result.updatedAt) {
          latestRecord.current = {
            recordId: result.recordId,
            updatedAt: result.updatedAt,
          }
          setRecordId(result.recordId)
          setUpdatedAt(result.updatedAt)
        }

        pendingFocus.current = nextFocusId ?? SCREEN_SHEET_ID
        setSheetGeneration((count) => count + 1)
        router.refresh()
      }

      return result
    },
    [acceptAction, projectId, toolId, router]
  )

  const reject = useCallback(
    async (
      suggestionId: string,
      nextFocusId?: string
    ): Promise<ScreenDecideResult> => {
      const result = await rejectAction({ projectId, toolId, suggestionId })

      if (result.status === "saved") {
        pendingFocus.current = nextFocusId ?? SCREEN_SHEET_ID
        setSuggestions(result.suggestions)
        router.refresh()
      }

      return result
    },
    [rejectAction, projectId, toolId, router]
  )

  const focusTarget = useCallback(
    (suggestion: ShownScreenSuggestion) => {
      // Table-row addition: focus the table itself.
      if (suggestion.rowId === null) {
        focusElement(document.getElementById(suggestion.tableKey))

        return
      }

      const found = rowById(
        currentTypedValues,
        suggestion.tableKey,
        suggestion.rowId
      )

      if (!found) {
        focusElement(document.getElementById(suggestion.tableKey))

        return
      }

      if (!suggestion.columnKey) {
        focusElement(document.getElementById(suggestion.tableKey))

        return
      }

      const cellId = `${suggestion.tableKey}-${found.index}-${suggestion.columnKey}`

      // List cell (e.g. Morph Matrix options): focus the specific option or Add option.
      if (suggestion.listPart) {
        const part = suggestion.listPart

        if (suggestion.itemTexts.length > 0) {
          const resolved = resolvedOptionLetters(suggestion, currentTypedValues)
          const firstIndex = resolved?.[0]?.index

          if (firstIndex !== undefined) {
            const input = document.getElementById(
              `${cellId}-${firstIndex}-${part}`
            )

            if (input) {
              focusElement(input)

              return
            }
          }
        }

        if (suggestion.addition?.to === "list") {
          const items = parseListCell(found.row[suggestion.columnKey])
          const slot = listNextSlot(items, part, suggestion.addition.labels)

          const slotInput = document.getElementById(
            `${cellId}-${slot.index}-${part}`
          )

          if (slotInput) {
            focusElement(slotInput)

            return
          }
        }

        const container = document.getElementById(cellId)

        // Where the new item would go, then the first one there is.
        const target =
          container?.querySelector<HTMLElement>("[data-add-item]") ??
          container?.querySelector<HTMLElement>("textarea, input, button") ??
          container

        if (target && !target.matches("input, textarea, select, button")) {
          target.tabIndex = -1
        }

        focusElement(target)

        return
      }

      const cell = document.getElementById(cellId)

      if (cell) {
        focusElement(cell)

        return
      }

      focusElement(document.getElementById(suggestion.tableKey))
    },
    [currentTypedValues]
  )

  return (
    <ScreenAiContext.Provider
      value={{
        projectId,
        toolId,
        mayAsk,
        mayDecide,
        whatIsSent,
        suggestions: shownSuggestions,
        sheetValues: currentSheetValues,
        typedValues: currentTypedValues,
        recordId: currentRecordId,
        updatedAt: currentUpdatedAt,
        sheetGeneration,
        working,
        setWorking,
        refused,
        setRefused,
        onValues,
        onSaved,
        checkWithAi,
        accept,
        reject,
        focusTarget,
      }}
    >
      {children}
    </ScreenAiContext.Provider>
  )
}
