"use client"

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

type ScreenAi = {
  mayDecide: boolean
  entries: ShownScreenAiEntry[]
  focusPlace: (entry: ShownScreenAiEntry) => void
  // Reads the page again. With `movesFocus` the keyboard then goes on to the box.
  readAgain: (movesFocus: boolean) => void
  dismiss: (id: string) => Promise<DismissAnswer>
  takeAway: (id: string) => void
  onValuesChange: ComponentProps<typeof RecordForm>["onValuesChange"]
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
  dismiss: dismissOnServer,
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
  dismiss: (input: {
    projectId: string
    toolId: string
    suggestionId: string
  }) => Promise<DismissScreenAiResult>
  children: ReactNode
}) {
  const router = useRouter()
  const [opened] = useState(read)
  const [typed, setTyped] = useState<ScreenValues>()
  // Gone from the box before the page was read again.
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set())
  const movesFocus = useRef(false)

  const values = useMemo(
    () => (isWriting ? typedValues(tool, read, typed ?? opened) : read),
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

  const onValuesChange = useCallback<NonNullable<ScreenAi["onValuesChange"]>>(
    (held, given) => setTyped(givenIds(held, given)),
    []
  )

  const shared: ScreenAi = {
    mayDecide,
    entries,
    focusPlace: ({ place }) => focusWarningPlace(place, tool, values),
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
    onValuesChange,
  }

  return <ScreenAiContext value={shared}>{children}</ScreenAiContext>
}

// The record form, which tells the box what is typed.
export function ScreenRecordForm(props: ComponentProps<typeof RecordForm>) {
  const ai = useScreenAi()

  return <RecordForm {...props} onValuesChange={ai?.onValuesChange} />
}
