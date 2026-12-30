"use client"

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"

import {
  pageId,
  withOpened,
  type KeptPage,
  type KeptPages,
  type OpenPage,
} from "@/lib/kept-pages"

type Known = {
  // What the server said last about each project's open pages, and about the pins.
  open: Record<string, { asOf: number; pages: OpenPage[] } | undefined>
  pins?: { asOf: number; pages: KeptPage[] }
  // What the person did and the server has not answered yet: opened, closed, pinned (with the
  // page) or unpinned. A page that was closed while it was open stays closed until the next page is
  // there.
  opened: ReadonlyMap<string, KeptPage>
  closed: ReadonlySet<string>
  pinned: ReadonlyMap<string, KeptPage | undefined>
}

const nothing: Known = {
  open: {},
  opened: new Map(),
  closed: new Set(),
  pinned: new Map(),
}

const without = <Value,>(from: ReadonlyMap<string, Value>, id: string) =>
  new Map([...from].filter(([each]) => each !== id))

type Store = {
  known: Known
  // Takes what the server read, unless something later is known.
  put: (kept: KeptPages) => void
  setOpened: (page: KeptPage) => void
  settleOpened: (id: string) => void
  setClosed: (id: string, isClosed: boolean) => void
  // Another page is there, so nothing that was closed on the way to it is held back.
  arrive: () => void
  // `page` is the pinned one, or undefined for one that was taken out.
  setPinned: (id: string, page: KeptPage | undefined) => void
  // One save ended. True once it was the last one that ran for this page.
  settlePinned: (id: string) => boolean
  // What takes the focus on the next page, once a page that was open is closed.
  focusNextRef: RefObject<{ page?: KeptPage } | undefined>
}

const Context = createContext<Store | undefined>(undefined)

// What a person has open and pinned, kept from page to page. Every page brings what the
// server knew as it was made, but one the browser still had, as after Back, is older than
// what happened since. So the later of the two counts (kept-here.tsx).
export function KeptPagesProvider({ children }: { children: ReactNode }) {
  const [known, setKnown] = useState(nothing)
  const focusNextRef = useRef<{ page?: KeptPage }>(undefined)
  // How many saves of a pin run now, for each page. What was pressed last counts until all
  // of them ended.
  const savesRef = useRef(new Map<string, number>())

  const put = useCallback(
    ({ asOf, projectId, open, pins }: KeptPages) =>
      setKnown((last) => ({
        ...last,
        open:
          projectId === undefined || (last.open[projectId]?.asOf ?? 0) > asOf
            ? last.open
            : { ...last.open, [projectId]: { asOf, pages: open } },
        pins: (last.pins?.asOf ?? 0) > asOf ? last.pins : { asOf, pages: pins },
      })),
    []
  )

  const setOpened = useCallback(
    (page: KeptPage) =>
      setKnown((last) => ({
        ...last,
        opened: new Map(last.opened).set(pageId(page), page),
      })),
    []
  )

  const settleOpened = useCallback(
    (id: string) =>
      setKnown((last) =>
        last.opened.has(id)
          ? { ...last, opened: without(last.opened, id) }
          : last
      ),
    []
  )

  const setClosed = useCallback(
    (id: string, isClosed: boolean) =>
      setKnown((last) => ({
        ...last,
        // What is closed is not on its way in any more.
        opened: isClosed ? without(last.opened, id) : last.opened,
        closed: new Set(
          isClosed
            ? [...last.closed, id]
            : [...last.closed].filter((each) => each !== id)
        ),
      })),
    []
  )

  const arrive = useCallback(
    () =>
      setKnown((last) =>
        last.closed.size === 0 ? last : { ...last, closed: nothing.closed }
      ),
    []
  )

  const setPinned = useCallback((id: string, page: KeptPage | undefined) => {
    savesRef.current.set(id, (savesRef.current.get(id) ?? 0) + 1)
    setKnown((last) => ({
      ...last,
      pinned: new Map(last.pinned).set(id, page),
    }))
  }, [])

  const settlePinned = useCallback((id: string) => {
    const left = (savesRef.current.get(id) ?? 1) - 1

    if (left > 0) {
      savesRef.current.set(id, left)

      return false
    }

    savesRef.current.delete(id)
    setKnown((last) => ({ ...last, pinned: without(last.pinned, id) }))

    return true
  }, [])

  const store = useMemo(
    () => ({
      known,
      put,
      setOpened,
      settleOpened,
      setClosed,
      arrive,
      setPinned,
      settlePinned,
      focusNextRef,
    }),
    [
      known,
      put,
      setOpened,
      settleOpened,
      setClosed,
      arrive,
      setPinned,
      settlePinned,
    ]
  )

  return <Context.Provider value={store}>{children}</Context.Provider>
}

export function useKeptStore(): Store {
  const store = useContext(Context)

  if (!store) {
    throw new Error("KeptPagesProvider is not around this page")
  }

  return store
}

// What is known now over what the page came with.
export function pagesNow(
  { known }: Pick<Store, "known">,
  kept: KeptPages
): Pick<KeptPages, "open" | "pins"> {
  const later = kept.projectId ? known.open[kept.projectId] : undefined

  const open = [...known.opened.values()]
    .filter((page) => page.projectId === kept.projectId)
    .reduce(
      (pages, page) => withOpened(pages, page, kept.asOf),
      later && later.asOf > kept.asOf ? later.pages : kept.open
    )

  const pins =
    known.pins && known.pins.asOf > kept.asOf ? known.pins.pages : kept.pins

  const newPins = [...known.pinned].flatMap(([id, page]) =>
    page && !pins.some((pin) => pageId(pin) === id) ? [page] : []
  )

  return {
    open: open.filter((page) => !known.closed.has(pageId(page))),
    pins: [
      ...pins.filter((pin) => {
        const id = pageId(pin)

        return !known.pinned.has(id) || known.pinned.get(id) !== undefined
      }),
      ...newPins,
    ],
  }
}
