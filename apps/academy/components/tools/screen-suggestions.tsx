"use client"

import { useRouter } from "next/navigation"
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { bringIntoView } from "@imhogen/ui/lib/first-wrong"
import { SuggestionsBox } from "@/components/minutes/suggestions-box"
import type { DecideResult } from "@/lib/minutes/suggestions"
import type {
  ShownScreenSuggestion,
  SuggestionPlace,
} from "@/lib/screen-suggestions"

// What the button Check with AI, the box AI suggestions and the sheet of a screen share:
// each is in another part of the page.

export const SCREEN_SUGGESTIONS_ID = "screen-suggestions"

const SHEET_ID = "screen-sheet"

type Shared = {
  // Reads the page again. It ends once the page shows what was read.
  readAgain: () => Promise<void>
  // While a suggestion is decided the sheet takes no typing.
  isWorking: boolean
  setIsWorking: (isWorking: boolean) => void
  // Counts how often the sheet began again, and the box was read again.
  round: { sheet: number; box: number }
  // Reads the page again after a decision, then gives the focus to the first of these
  // that is there. With `begins` the sheet takes the answers that were read: a student's
  // sheet otherwise keeps those it began with, so typing is never taken away.
  goOn: (step: {
    begins: boolean
    focusIds: readonly string[]
  }) => Promise<void>
}

const SharedContext = createContext<Shared | null>(null)

export function useScreenSuggestions(): Shared {
  const shared = useContext(SharedContext)

  if (!shared) {
    throw new Error(
      "The suggestions of a screen need ScreenSuggestions above them"
    )
  }

  return shared
}

// Around the top bar and the sheet of a screen.
export function ScreenSuggestions({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [isReading, startReading] = useTransition()
  const waiting = useRef<(() => void)[]>([])
  const [isWorking, setIsWorking] = useState(false)
  const [round, setRound] = useState({ sheet: 0, box: 0 })
  const [focusIds, setFocusIds] = useState<readonly string[]>([])

  useEffect(() => {
    if (isReading) {
      return
    }

    for (const done of waiting.current.splice(0)) {
      done()
    }
  }, [isReading])

  const readAgain = useCallback(
    () =>
      new Promise<void>((resolve) => {
        waiting.current.push(resolve)
        startReading(() => router.refresh())
      }),
    [router]
  )

  const goOn = useCallback<Shared["goOn"]>(
    async ({ begins, focusIds: next }) => {
      await readAgain()
      setRound(({ sheet, box }) => ({
        sheet: begins ? sheet + 1 : sheet,
        box: box + 1,
      }))
      setIsWorking(false)
      setFocusIds([...next])
    },
    [readAgain]
  )

  // Once the box and the sheet are drawn again, and the sheet can be used.
  useEffect(() => {
    focusIds
      .map((id) => document.getElementById(id))
      .find((element) => element !== null)
      ?.focus()
  }, [focusIds])

  const shared = useMemo(
    () => ({ readAgain, isWorking, setIsWorking, round, goOn }),
    [readAgain, isWorking, round, goOn]
  )

  return (
    <SharedContext.Provider value={shared}>{children}</SharedContext.Provider>
  )
}

// Around the sheet itself.
export function SuggestedSheet({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  const { isWorking, round } = useScreenSuggestions()

  return (
    <div
      id={SHEET_ID}
      role="group"
      aria-label={label}
      tabIndex={-1}
      inert={isWorking}
      className="min-w-0 outline-none"
    >
      <Fragment key={round.sheet}>{children}</Fragment>
    </div>
  )
}

const isShown = (element: Element) => element.getClientRects().length > 0

// The row's own part of the table as it is on the page now, found by its comment button:
// a row may have moved since the page was read.
const rowOf = (sheet: HTMLElement, field: string, key: string) =>
  [...sheet.querySelectorAll<HTMLElement>("[data-comment-row]")]
    .find(
      (button) =>
        button.dataset.commentRow === JSON.stringify([field, key]) &&
        isShown(button)
    )
    ?.closest<HTMLElement>('[role="row"]')

// Brings the place of a suggestion into view, with the focus in it.
function openPlace({ field, row }: SuggestionPlace) {
  const sheet = document.getElementById(SHEET_ID)

  if (!sheet) {
    return
  }

  const byId = (id: string) => document.getElementById(id)

  if (!row) {
    bringIntoView(byId(`${field}-title`) ?? byId(field) ?? sheet)

    return
  }

  const inSheet = rowOf(sheet, field, row.key)

  const cell =
    inSheet?.querySelector<HTMLElement>(
      `[id^="${CSS.escape(field)}-"][id$="-${CSS.escape(row.column)}"]`
    ) ?? byId(`${field}-${row.index}-${row.column}`)

  bringIntoView(cell ?? inSheet ?? byId(`${field}-title`) ?? sheet)
}

type Decide = (input: {
  projectId: string
  toolId: string
  suggestionId: string
}) => Promise<DecideResult>

// The box above the sheet, only while something waits.
export function ScreenSuggestionsBox({
  projectId,
  toolId,
  suggestions,
  mayDecide,
  accept,
  reject,
}: {
  projectId: string
  toolId: string
  suggestions: readonly ShownScreenSuggestion[]
  mayDecide: boolean
  accept: Decide
  reject: Decide
}) {
  const { round, setIsWorking, goOn } = useScreenSuggestions()

  // The sheet begins again after it, so nothing typed may be left behind.
  const after = (decide: Decide) => async (suggestionId: string) =>
    (await saveAll()) ? decide({ projectId, toolId, suggestionId }) : undefined

  return (
    <SuggestionsBox
      key={round.box}
      titleId={SCREEN_SUGGESTIONS_ID}
      quoteLabel="From your text"
      suggestions={suggestions.map(({ where, place, ...suggestion }) => ({
        ...suggestion,
        where: { name: where, onOpen: () => openPlace(place) },
      }))}
      stops={Object.fromEntries(
        suggestions.flatMap(({ id, stop }) =>
          stop === undefined ? [] : [[id, stop]]
        )
      )}
      mayDecide={mayDecide}
      onAccept={after(accept)}
      onReject={after(reject)}
      onWorking={setIsWorking}
      onReload={async (...focusIds) => {
        setIsWorking(true)

        // After a refusal something may have been typed meanwhile. What cannot be saved
        // stays in the sheet, which says why.
        const begins = await saveAll()

        await goOn({
          begins,
          focusIds: [...focusIds, SCREEN_SUGGESTIONS_ID, SHEET_ID],
        })
      }}
    />
  )
}
