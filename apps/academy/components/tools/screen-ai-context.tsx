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
  useTransition,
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

type DecideOnServer = (input: {
  projectId: string
  toolId: string
  suggestionId: string
}) => Promise<DismissScreenAiResult>

type ScreenAi = {
  mayDecide: boolean
  entries: ShownScreenAiEntry[]
  focusPlace: (entry: ShownScreenAiEntry) => void
  // Reads the page again. With `movesFocus` the keyboard then goes on to the box.
  readAgain: (movesFocus: boolean) => void
  dismiss: (id: string) => Promise<DismissAnswer>
  takeAway: (id: string) => void
  accept: (id: string) => Promise<DismissAnswer>
  // Reads the page again and gives the form the answers that were read: a student's form
  // otherwise keeps those it began with. Then the first of these IDs has the focus.
  beginAgain: (focusIds: readonly string[]) => Promise<void>
  // While the form takes no typing, as it begins again after this.
  isShut: boolean
  // Counts how often the form began again.
  round: number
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
  accept: acceptOnServer,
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
  accept: DecideOnServer
  dismiss: DecideOnServer
  children: ReactNode
}) {
  const router = useRouter()
  const [opened, setOpened] = useState(read)
  const [typed, setTyped] = useState<ScreenValues>()
  // Gone from the box before the page was read again.
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set())
  const movesFocus = useRef(false)
  const [isReading, startReading] = useTransition()
  const [isAccepting, setIsAccepting] = useState(false)
  // Where the focus goes once the form began again. Undefined while it does not.
  const [beginsAt, setBeginsAt] = useState<readonly string[]>()

  const [began, setBegan] = useState<{
    round: number
    focusIds: readonly string[]
  }>({ round: 0, focusIds: [] })

  // The page was read, so the form begins with what it holds now.
  if (beginsAt && !isReading) {
    setBeginsAt(undefined)
    setOpened(read)
    setTyped(undefined)
    setBegan({ round: began.round + 1, focusIds: beginsAt })
  }

  useEffect(() => {
    if (began.round > 0) {
      focusSoon(began.focusIds)
    }
  }, [began])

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

  // The server looks at what is saved.
  const decide = async (
    onServer: DecideOnServer,
    suggestionId: string
  ): Promise<DismissAnswer> =>
    (await saveAll())
      ? onServer({ projectId, toolId: tool.id, suggestionId })
      : { status: "lost", message: screenCheckMessages.notSaved }

  const shared: ScreenAi = {
    mayDecide,
    entries,
    focusPlace: ({ place }) => focusWarningPlace(place, tool, values),
    readAgain: (moves) => {
      movesFocus.current = moves
      router.refresh()
    },
    dismiss: (id) => decide(dismissOnServer, id),
    accept: async (id) => {
      setIsAccepting(true)

      try {
        return await decide(acceptOnServer, id)
      } finally {
        setIsAccepting(false)
      }
    },
    beginAgain: async (focusIds) => {
      // What cannot be saved stays in the form, which says why.
      if (await saveAll()) {
        setBeginsAt(focusIds)
        startReading(() => router.refresh())
      } else {
        router.refresh()
        focusSoon(focusIds)
      }
    },
    isShut: isAccepting || beginsAt !== undefined,
    round: began.round,
    takeAway: (id) => {
      setTaken((before) => new Set([...before, id]))
      router.refresh()
    },
    onValuesChange,
  }

  return <ScreenAiContext value={shared}>{children}</ScreenAiContext>
}

// The record form, which tells the box what is typed, and begins again after an accept.
export function ScreenRecordForm(props: ComponentProps<typeof RecordForm>) {
  const ai = useScreenAi()

  return (
    <div className="contents" inert={ai?.isShut}>
      <RecordForm
        {...props}
        key={ai?.round}
        onValuesChange={ai?.onValuesChange}
      />
    </div>
  )
}
