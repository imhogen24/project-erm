"use client"

import { usePathname, useRouter } from "next/navigation"
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react"
import { flushSync } from "react-dom"

import { LeaveQuestion, saveAll } from "@imhogen/ui/components/leave-guard"
import { pagesNow, useKeptStore } from "@/components/kept-pages/kept-provider"
import {
  useOpenOneMinutes,
  useShownMinutes,
} from "@/components/minutes/minutes-provider"
import {
  afterClosing,
  MOST_PINS,
  pageId,
  PINS_FULL,
  withOpened,
  type KeptPage,
  type KeptPages,
  type PageRef,
} from "@/lib/kept-pages"
import {
  closeOpenedAction,
  pinPageAction,
  rememberOpenedAction,
  unpinPageAction,
  type KeptAnswer,
} from "@/lib/kept-pages-actions"
import { projectPath } from "@/lib/project-paths"

const NOT_SAVED = "It was not saved. Try again."

type Here = {
  // What stands in the strip, and the ID of the one whose page is open.
  open: KeptPage[]
  current?: string
  pins: KeptPage[]
  // The page the slim bar names, if a menu has it.
  page?: KeptPage
  isPinned: boolean
  // Why it cannot be pinned, or that the last press failed.
  reason?: string
  isRefused: boolean
  openPage: (event: MouseEvent<HTMLAnchorElement>, page: KeptPage) => void
  closePage: (page: KeptPage, button: HTMLElement) => void
  pressPin: () => void
  unpin: (page: KeptPage, button: HTMLElement) => void
}

const Context = createContext<Here | undefined>(undefined)

export function useKeptHere(): Here {
  const here = useContext(Context)

  if (!here) {
    throw new Error("KeptPagesHere is not around this page")
  }

  return here
}

const nameOf = ({ projectId, kind, key }: PageRef): PageRef => ({
  ...(projectId && { projectId }),
  kind,
  key,
})

const isShown = (element: Element) => element.getClientRects().length > 0

const shownOf = (selector: string, within: ParentNode = document) =>
  [...within.querySelectorAll<HTMLElement>(selector)].find(isShown)

// The entry of this page, in the strip or in the group of the menu that is open, or the title
// of the page once there is none.
function focusOn(page: KeptPage | undefined, menu?: Element | null) {
  const entry =
    page && shownOf(`[data-open-page="${CSS.escape(pageId(page))}"]`)

  // The phone's Menu closes when the focus leaves it.
  const rest = menu instanceof HTMLElement ? menu : shownOf("main h1")

  if (!entry && rest && rest !== menu) {
    rest.tabIndex = -1
  }

  ;(entry ?? rest)?.focus({ preventScroll: true })
}

const menuAround = (element: Element) =>
  element.closest('[data-slot="popover-content"]')

// What the person has open and pinned, for the frame of the page that is open: the strip, the
// menus and the button Pin all ask here (kept-parts.tsx). It remembers the page once it is
// there, and nobody waits for that. All of it is in the page as the server sends it.
export function KeptPagesHere({
  kept,
  page,
  children,
}: {
  // As the server read it for this page.
  kept: KeptPages
  page?: KeptPage
  children: ReactNode
}) {
  const store = useKeptStore()
  const { known, put, setOpened, settleOpened, arrive, focusNextRef } = store
  const router = useRouter()
  const path = usePathname()
  const openOneMinutes = useOpenOneMinutes()
  const shownMinutes = useShownMinutes()
  // What waits for Leave, once saving failed.
  const [asking, setAsking] = useState<{ go: () => void }>()
  const [failed, setFailed] = useState<string>()
  const isLeaving = useRef(false)
  const { projectId } = kept

  const screen = page?.kind === "screen" ? page : undefined
  const current = screen && pageId(screen)
  const now = pagesNow(store, kept)

  const open = (
    screen && !known.closed.has(pageId(screen))
      ? withOpened(now.open, screen, kept.asOf)
      : now.open
  ).map((each) =>
    // Minutes open over the page that is there.
    each.kind === "minutes"
      ? { ...each, href: `${path}?minutes=${each.key}` }
      : each
  )

  // The project is named only where it is another one than the open one.
  const pins = now.pins.map(({ of, ...pin }) =>
    pin.projectId !== undefined && pin.projectId === projectId
      ? pin
      : { ...pin, ...(of && { of }) }
  )

  const pageIs = page && pageId(page)
  const isPinned = pins.some((pin) => pageId(pin) === pageIs)
  const isFull = !isPinned && pins.length >= MOST_PINS
  const isRefused = !isFull && failed !== undefined && failed === pageIs

  // Remembering is a note beside the page. When it fails nothing is said.
  const screenKey = screen?.key
  const screenRef = useRef(screen)

  useEffect(() => {
    screenRef.current = screen
  })

  useEffect(() => {
    arrive()

    if (focusNextRef.current) {
      const { page: next } = focusNextRef.current

      focusNextRef.current = undefined
      // After the phone's Menu gave its focus back.
      setTimeout(() => focusOn(next))
    }

    const opened = screenRef.current

    if (projectId && opened) {
      // Until the server knows it, so it stays when somebody goes on or back at once.
      setOpened(opened)

      void rememberOpenedAction({ page: nameOf(opened), projectId })
        .then((answer) => answer && put(answer.kept))
        .catch(() => undefined)
        .finally(() => settleOpened(pageId(opened)))
    }
  }, [
    path,
    projectId,
    screenKey,
    arrive,
    focusNextRef,
    put,
    setOpened,
    settleOpened,
  ])

  // As they open, and once more as they close, when they may have another title.
  useEffect(() => {
    if (!projectId || !shownMinutes) {
      return
    }

    const remember = () =>
      void rememberOpenedAction({
        page: { projectId, kind: "minutes", key: shownMinutes },
        projectId,
      })
        .then((answer) => answer && put(answer.kept))
        .catch(() => undefined)

    remember()

    return remember
  }, [projectId, shownMinutes, put])

  // A jump made by code does not wait for a sheet to save, as a link does.
  async function leave(go: () => void) {
    if (await saveAll()) {
      go()
    } else {
      setAsking({ go })
    }
  }

  function openPage(event: MouseEvent<HTMLAnchorElement>, to: KeptPage) {
    if (
      to.kind === "minutes" &&
      event.button === 0 &&
      !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    ) {
      event.preventDefault()
      void leave(() => openOneMinutes(to.key))
    }
  }

  const close = (which: KeptPage) =>
    closeOpenedAction({ page: nameOf(which), projectId })

  // To the neighbour, once it is saved and the server knows, so the next page does not bring
  // the closed one back.
  async function closeAndGo(which: KeptPage, next: KeptPage | undefined) {
    if (isLeaving.current) {
      return
    }

    isLeaving.current = true
    store.setClosed(pageId(which), true)
    focusNextRef.current = { page: next }

    await close(which)
      .then((answer) => answer && put(answer.kept))
      .catch(() => undefined)

    isLeaving.current = false

    if (projectId) {
      router.push(
        next === undefined
          ? projectPath(projectId)
          : next.kind === "minutes"
            ? `${projectPath(projectId)}?minutes=${next.key}`
            : next.href
      )
    }
  }

  function closePage(which: KeptPage, button: HTMLElement) {
    const id = pageId(which)
    const { left, next } = afterClosing(open, which)

    if (id === current) {
      void leave(() => void closeAndGo(which, next))

      return
    }

    const menu = menuAround(button)

    // At once, so the focus has the next entry to go to.
    flushSync(() => store.setClosed(id, true))
    focusOn(left.length > 1 ? next : undefined, menu)

    void close(which)
      .then((answer) => answer && put(answer.kept))
      // It is there again, as it was not closed.
      .catch(() => undefined)
      .finally(() => store.setClosed(id, false))
  }

  async function savePin(
    which: KeptPage,
    save: (input: {
      page: PageRef
      projectId?: string
    }) => Promise<KeptAnswer | undefined>
  ) {
    const id = pageId(which)

    setFailed(undefined)

    const answer = await save({ page: nameOf(which), projectId }).catch(
      () => undefined
    )

    if (answer) {
      put(answer.kept)
    }

    // Another press on the same page still runs, and what it says counts.
    if (store.settlePinned(id) && (!answer || answer.refusal)) {
      setFailed(id)
    }
  }

  function pressPin() {
    if (page && pageIs) {
      store.setPinned(pageIs, isPinned ? undefined : page)
      void savePin(page, isPinned ? unpinPageAction : pinPageAction)
    }
  }

  function unpin(which: KeptPage, button: HTMLElement) {
    const id = pageId(which)
    const menu = button.closest("nav")
    const at = pins.findIndex((pin) => pageId(pin) === id)
    const next = pins[at + 1] ?? pins[at - 1]

    flushSync(() => store.setPinned(id, undefined))

    // To the next one, or to Search, which stands over the group.
    ;(next
      ? shownOf(
          `[data-pinned-page="${CSS.escape(pageId(next))}"]`,
          menu ?? document
        )
      : shownOf("button", menu ?? document)
    )?.focus({ preventScroll: true })

    void savePin(which, unpinPageAction)
  }

  return (
    <Context.Provider
      value={{
        open,
        current,
        pins,
        page,
        isPinned,
        reason: isFull ? PINS_FULL : isRefused ? NOT_SAVED : undefined,
        isRefused,
        openPage,
        closePage,
        pressPin,
        unpin,
      }}
    >
      {children}
      <LeaveQuestion
        open={asking !== undefined}
        onStay={() => setAsking(undefined)}
        onLeave={() => {
          setAsking(undefined)
          asking?.go()
        }}
      />
    </Context.Provider>
  )
}
