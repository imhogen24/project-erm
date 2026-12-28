"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@imhogen/ui/components/ui/alert-dialog"

// The link a click is following, when it leaves this page for another page
// of the app in the same tab. A new tab, a download, a link to another site
// or to a place on this page is not leaving.
function leavingTo(event: MouseEvent): string | undefined {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return undefined
  }

  const link =
    event.target instanceof Element ? event.target.closest("a[href]") : null

  if (
    !(link instanceof HTMLAnchorElement) ||
    (link.target !== "" && link.target !== "_self") ||
    link.hasAttribute("download")
  ) {
    return undefined
  }

  const to = new URL(link.href, window.location.href)

  if (
    to.origin !== window.location.origin ||
    (to.pathname === window.location.pathname &&
      to.search === window.location.search)
  ) {
    return undefined
  }

  return `${to.pathname}${to.search}${to.hash}`
}

// Every form with something unsaved now. Two can be open at once, such as a sheet and
// the minutes in the panel over it, and a link leaves both.
const waiting = new Set<() => Promise<boolean>>()

const watchers = new Set<() => void>()

const told = () => {
  for (const watcher of watchers) {
    watcher()
  }
}

const watch = (watcher: () => void) => {
  watchers.add(watcher)

  return () => {
    watchers.delete(watcher)
  }
}

// Whether any form on the page has something unsaved now, for a button beside it that is
// about what was saved.
export const useHasUnsaved = () =>
  useSyncExternalStore(
    watch,
    () => waiting.size > 0,
    () => false
  )

// Saves all of them. False when one could not be. For a step beside a form that reads
// what was typed in it.
export const saveAll = async () =>
  (await Promise.all([...waiting].map((save) => save()))).every(Boolean)

// While anything typed is not saved yet, leaving the page is held. A link in
// the app saves first and then goes; only when that save fails is the person
// asked, Leave or Stay. Closing or reloading the tab cannot wait for a save,
// so the browser asks its own question. Back and Forward save on the way out.
// At any other time nothing is asked.
export function LeaveGuard({
  active,
  flush,
}: {
  active: boolean
  flush: () => Promise<boolean>
}) {
  const router = useRouter()
  const [asking, setAsking] = useState<string>()
  const saveFirst = useRef(flush)

  useEffect(() => {
    saveFirst.current = flush
  })

  useEffect(() => {
    if (!active) {
      return
    }

    const saveThis = () => saveFirst.current()

    waiting.add(saveThis)
    told()

    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
    }

    // Caught before the app's own link handling, so the page stays put
    // until the person chooses.
    function click(event: MouseEvent) {
      const to = leavingTo(event)

      if (to) {
        event.preventDefault()
        event.stopPropagation()
        void saveAll().then((saved) =>
          saved ? router.push(to) : setAsking(to)
        )
      }
    }

    // The browser's Back and Forward move within the app and cannot be held,
    // so what was typed is sent at once on the way out.
    function historyMove() {
      void saveFirst.current()
    }

    window.addEventListener("beforeunload", beforeUnload)
    window.addEventListener("popstate", historyMove)
    document.addEventListener("click", click, true)

    return () => {
      waiting.delete(saveThis)
      told()
      window.removeEventListener("beforeunload", beforeUnload)
      window.removeEventListener("popstate", historyMove)
      document.removeEventListener("click", click, true)
    }
  }, [active, router])

  return (
    <LeaveQuestion
      open={asking !== undefined}
      onStay={() => setAsking(undefined)}
      onLeave={() => {
        if (asking) {
          router.push(asking)
        }
      }}
    />
  )
}

// The question once saving failed. A form in a panel asks it before the panel closes.
export function LeaveQuestion({
  open,
  returnTo,
  onStay,
  onLeave,
}: {
  open: boolean
  // What has the focus again after Stay, for a dialog that a click beside it closes: that
  // click took the focus already. Left out, whatever has it as the question opens.
  returnTo?: () => Element | null
  onStay: () => void
  onLeave: () => void
}) {
  // Where the focus was, which has it again after Stay.
  const from = useRef<Element | null>(null)
  const isLeaving = useRef(false)

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onStay()
        }
      }}
    >
      <AlertDialogContent
        onOpenAutoFocus={() => {
          from.current = returnTo?.() ?? document.activeElement
          isLeaving.current = false
        }}
        onCloseAutoFocus={(event) => {
          if (
            !isLeaving.current &&
            from.current instanceof HTMLElement &&
            from.current.isConnected
          ) {
            event.preventDefault()
            from.current.focus({ preventScroll: true })
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            Your latest changes are not saved yet. Leave anyway?
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              isLeaving.current = true
              onLeave()
            }}
          >
            Leave
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
