"use client"

import { MagnifyingGlassIcon } from "@phosphor-icons/react"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react"

import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@imhogen/ui/components/ui/command"

export type CommandRow = {
  // Its own in the whole list.
  id: string
  name: string
  // The quiet second part.
  detail?: string
  // Shown greyed, and never picked.
  isOff?: boolean
  // A sign before the name, such as that of its state. It is not read out, so `detail` says
  // the same in words.
  sign?: ReactNode
}

export type CommandRows<Row extends CommandRow> = {
  heading: string
  rows: Row[]
}

const NOTHING_FITS = "Nothing fits. Try other words."

// A window that can hold text nobody saved yet, or that uses the keys itself, such as
// the drawing canvas.
const WINDOWS = ["dialog-content", "sheet-content", "alert-dialog-content"]
  .map((slot) => `[data-slot="${slot}"]:not([data-state="closed"])`)
  .join(", ")

// Ctrl+K or Cmd+K, also with Caps Lock. With Shift or Alt it is another shortcut.
export const isMenuKey = (
  event: Pick<
    KeyboardEvent,
    "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"
  >
) =>
  event.key.toLowerCase() === "k" &&
  event.ctrlKey !== event.metaKey &&
  !event.shiftKey &&
  !event.altKey

// The row Enter picks: the one the person moved to, or else the first that can be
// picked.
export function markedRow<Row extends CommandRow>(
  groups: readonly CommandRows<Row>[],
  movedTo?: string
): Row | undefined {
  const rows = groups.flatMap((group) => group.rows).filter((row) => !row.isOff)

  return rows.find(({ id }) => id === movedTo) ?? rows[0]
}

// What has the focus again once the menu closes. A list or a small menu that hangs from
// a button closes as this one opens, so its button stands for it.
function focusedAt(element: Element | null): Element | null {
  const list = element?.closest(
    '[data-slot="popover-content"], [data-slot="select-content"]'
  )

  return list?.id
    ? document.querySelector(`[aria-controls="${CSS.escape(list.id)}"]`)
    : element
}

// An open pick list keeps the pointer and the keyboard to itself, also under a dialog, so
// it is left as Escape leaves it.
const leavePickList = () =>
  document
    .querySelector('[data-slot="select-content"][data-state="open"]')
    ?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    )

const OpenMenu = createContext<(from: Element | null) => void>(() => undefined)

// The command menu: a search box over one list of rows in groups, opened with Ctrl+K,
// Cmd+K or a CommandMenuButton in `children`. The app gives the rows a search finds and
// carries out the one that is picked, once the menu is closed and the focus is back.
export function CommandMenu<Row extends CommandRow>({
  title,
  placeholder,
  groupsOf,
  notice,
  onOpen,
  onPick,
  children,
}: {
  title: string
  placeholder: string
  // The groups of a search, "" before anything is typed. One without rows is not drawn.
  groupsOf: (search: string) => CommandRows<Row>[]
  // Said under the rows while some are still being read, or when they could not be.
  notice?: string
  onOpen?: () => void
  onPick: (row: Row) => void
  children: ReactNode
}) {
  const [isOpen, setIsOpen] = useState(false)
  const from = useRef<Element | null>(null)
  const picked = useRef<Row>(undefined)
  // From closing until the focus is back, a moment later.
  const isReturning = useRef(false)

  const open = useCallback(
    (opener: Element | null) => {
      // Opened again before the focus was back, it still belongs where it was first.
      if (!isReturning.current) {
        from.current = focusedAt(opener)
      }

      isReturning.current = false
      leavePickList()
      setIsOpen(true)
      onOpen?.()
    },
    [onOpen]
  )

  const close = useCallback(() => {
    isReturning.current = true
    setIsOpen(false)
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || !isMenuKey(event)) {
        return
      }

      // The browser never takes the keys, also while they are held down or refused.
      event.preventDefault()

      if (event.repeat) {
        return
      }

      if (isOpen) {
        close()
      } else if (!document.querySelector(WINDOWS)) {
        open(document.activeElement)
      }
    }

    window.addEventListener("keydown", onKeyDown)

    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, open, close])

  return (
    <OpenMenu.Provider value={open}>
      {children}
      <CommandDialog
        open={isOpen}
        onOpenChange={(next) => {
          if (!next) {
            close()
          }
        }}
        title={title}
        description={placeholder}
        onCloseAutoFocus={(event) => {
          event.preventDefault()

          if (isReturning.current && from.current instanceof HTMLElement) {
            from.current.focus({ preventScroll: true })
          }

          isReturning.current = false

          if (picked.current) {
            onPick(picked.current)
            picked.current = undefined
          }
        }}
        // Near the top on a phone, where the keyboard covers the lower half. It goes at
        // once, as what was picked waits for it, and so does an empty search when it is
        // opened again right away.
        className="top-4 rounded-[var(--radius-control)]! sm:top-[12vh] sm:max-w-xl data-closed:animate-none!"
      >
        <CommandBox
          placeholder={placeholder}
          groupsOf={groupsOf}
          notice={notice}
          onPick={(row) => {
            picked.current = row
            close()
          }}
        />
      </CommandDialog>
    </OpenMenu.Provider>
  )
}

// The row with an ID, as it is drawn.
const rowIn = (list: HTMLElement | null, id: string) =>
  Array.from(list?.querySelectorAll<HTMLElement>("[cmdk-item]") ?? []).find(
    ({ dataset }) => dataset.value === id
  )

// What is in the dialog. It is new each time the menu opens, so its search starts empty.
function CommandBox<Row extends CommandRow>({
  placeholder,
  groupsOf,
  notice,
  onPick,
}: {
  placeholder: string
  groupsOf: (search: string) => CommandRows<Row>[]
  notice?: string
  onPick: (row: Row) => void
}) {
  const [search, setSearch] = useState("")
  const [current, setCurrent] = useState<string>()
  // Whether the person chose the marked row, with the arrows or the pointer.
  const [hasMoved, setHasMoved] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  const groups = groupsOf(search.trim()).filter(({ rows }) => rows.length > 0)
  const marked = markedRow(groups, hasMoved ? current : undefined)?.id ?? ""

  const place = groups
    .flatMap(({ rows }) => rows)
    .findIndex(({ id }) => id === marked)

  const message = notice ?? (groups.length === 0 ? NOTHING_FITS : undefined)

  // cmdk names the marked row to a screen reader only when it marked it itself, not when
  // rows that came later moved the mark.
  useLayoutEffect(() => {
    const row = rowIn(list.current, marked)

    if (row) {
      input.current?.setAttribute("aria-activedescendant", row.id)
    } else {
      input.current?.removeAttribute("aria-activedescendant")
    }
  })

  // What Enter opens is always in view, also below many rows that cannot be picked and
  // when rows that came later moved it.
  useLayoutEffect(() => {
    rowIn(list.current, marked)?.scrollIntoView({ block: "nearest" })
  }, [search, marked, place])

  return (
    <Command
      shouldFilter={false}
      // Ctrl+K closes the menu, where cmdk would move up.
      vimBindings={false}
      label={placeholder}
      value={marked}
      onValueChange={setCurrent}
      onKeyDown={(event) => {
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
          setHasMoved(true)
        }
      }}
      className="h-auto min-w-0 rounded-[var(--radius-control)] **:data-[slot=input-group]:h-(--command-field,3rem)! **:data-[slot=input-group]:rounded-[var(--radius-control)]"
    >
      <CommandInput
        ref={input}
        value={search}
        onValueChange={(next) => {
          setSearch(next)
          setHasMoved(false)
          list.current?.scrollTo({ top: 0 })
        }}
        placeholder={placeholder}
        className="text-base text-ellipsis"
      />
      <CommandList
        ref={list}
        label={placeholder}
        onPointerMove={() => setHasMoved(true)}
        className="max-h-[min(28rem,55dvh)]"
      >
        {groups.map(({ heading, rows }) => (
          <CommandGroup key={heading} heading={heading}>
            {rows.map((row) => (
              <CommandItem
                key={row.id}
                value={row.id}
                disabled={row.isOff}
                aria-label={[row.name, row.detail].filter(Boolean).join(", ")}
                onSelect={() => onPick(row)}
                className="min-h-11 rounded-[calc(var(--radius-control)-0.25rem)]! px-3 py-1.5 text-sm data-selected:bg-[var(--surface-chosen)] [&>svg]:hidden"
              >
                {row.sign && (
                  <span
                    aria-hidden
                    data-slot="command-sign"
                    className="flex h-lh shrink-0 items-center self-start"
                  >
                    {row.sign}
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col wrap-anywhere">
                  {row.name}
                  {row.detail && (
                    <span className="text-xs text-muted-foreground">
                      {row.detail}
                    </span>
                  )}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
      <p
        role="status"
        className="px-3.5 text-sm text-muted-foreground not-empty:py-3"
      >
        {message}
      </p>
    </Command>
  )
}

const noChange = () => () => undefined

const isApple = () => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent)

// The row of an app's menu that opens the command menu. It looks like a NavLink. The keys
// are only in the sidebar, as a phone has none.
export function CommandMenuButton({ children }: { children: ReactNode }) {
  const open = useContext(OpenMenu)
  const onApple = useSyncExternalStore(noChange, isApple, () => false)

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      data-closes-menu
      onClick={(event: MouseEvent<HTMLButtonElement>) =>
        open(event.currentTarget)
      }
      className="nav-link w-full text-left"
    >
      <MagnifyingGlassIcon aria-hidden className="nav-icon" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span aria-hidden className="hidden text-xs xl:inline">
        {onApple ? "⌘K" : "Ctrl K"}
      </span>
    </button>
  )
}
