"use client"

import { useLayoutEffect, useRef, useState } from "react"

import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { LeaveQuestion } from "@imhogen/ui/components/leave-guard"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@imhogen/ui/components/ui/sheet"
import { MinutesDraft } from "@/components/minutes/minutes-draft"
import { MinutesList, type Place } from "@/components/minutes/minutes-list"
import {
  firstFilter,
  MinutesTasks,
  type TaskFilter,
} from "@/components/minutes/minutes-tasks"
import type { Behind } from "@/lib/minutes/shown"

// Where the focus goes once the panel closes, when no link on the page opened it: its
// button in the menu, or the phone's Menu. With the sidebar closed, the button that opens it again. Only one of them is on
// the screen.
const RETURNS_TO =
  '[data-minutes-button], [data-nav-menu], [data-sidebar-toggle="open"]'

const isShown = (element: Element) => element.getClientRects().length > 0

// Back to the link on the page that opened the panel, such as the one in the box Review
// minutes. Opening it may have moved the page, so the link comes into view again.
function giveFocusBack(link: HTMLAnchorElement | undefined) {
  if (link && isShown(link)) {
    link.focus()

    return
  }

  Array.from(document.querySelectorAll<HTMLElement>(RETURNS_TO))
    .find(isShown)
    ?.focus({ preventScroll: true })
}

// Saves what is typed in the draft that is open. False when that failed.
export type SaveFirst = () => Promise<boolean>

const views = ["Minutes", "Tasks"] as const

// The minutes of a project, or one set of them, from the right over the page. What is
// typed is saved before the draft goes, and when that fails, the person is asked.
export function MinutesPanel({
  projectId,
  behind,
  address,
  isOpen,
  openId,
  onShow,
  onClose,
}: {
  projectId: string
  behind: Behind
  // The page behind the panel. Another one starts the list on its own phase.
  address: string
  isOpen: boolean
  openId: string | undefined
  onShow: (minutesId: string | undefined) => void
  onClose: () => void
}) {
  const saveFirstRef = useRef<SaveFirst>(undefined)
  const linkRef = useRef<HTMLAnchorElement>(undefined)
  const [asking, setAsking] = useState<{ go: () => void }>()
  // The phase picked on this page.
  const [picked, setPicked] = useState<{ address: string; place: Place }>()
  // The draft just left for the list, whose row takes the focus.
  const [leftId, setLeftId] = useState<string>()
  const [view, setView] = useState<(typeof views)[number]>("Minutes")
  // Picked by hand, the view leaves the focus on the choice.
  const [isPicked, setIsPicked] = useState(false)
  const [filter, setFilter] = useState<TaskFilter>(firstFilter)
  const [leftItem, setLeftItem] = useState<string>()

  // Before anything in the panel takes the focus, which is still on what opened it.
  useLayoutEffect(() => {
    if (isOpen) {
      const opener = document.activeElement

      linkRef.current = opener instanceof HTMLAnchorElement ? opener : undefined
    }
  }, [isOpen])

  async function leave(go: () => void) {
    if (saveFirstRef.current && !(await saveFirstRef.current())) {
      setAsking({ go })
    } else {
      go()
    }
  }

  function toList() {
    setLeftId(openId)
    setIsPicked(false)
    onShow(undefined)
  }

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          void leave(onClose)
        }
      }}
    >
      <SheetContent
        side="right"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          setLeftId(undefined)
          setLeftItem(undefined)
          setIsPicked(false)
          giveFocusBack(linkRef.current)
        }}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:w-3/4 data-[side=right]:xl:w-1/2"
      >
        <SheetHeader className="border-b pr-14">
          <SheetTitle className="text-lg">Meeting minutes</SheetTitle>
        </SheetHeader>
        {openId ? (
          <MinutesDraft
            key={openId}
            projectId={projectId}
            minutesId={openId}
            backLabel={view === "Tasks" ? "All tasks" : "All minutes"}
            saveFirstRef={saveFirstRef}
            onBack={() => void leave(toList)}
            onDeleted={() => onShow(undefined)}
          />
        ) : (
          <>
            <div className="shrink-0 border-b px-4 py-3">
              <SegmentedChoice
                label="View"
                value={view}
                choices={views.map((value) => ({ value }))}
                onChange={(value) => {
                  const next = views.find((each) => each === value)

                  // Empty when the chosen one is pressed again.
                  if (next) {
                    setView(next)
                    setIsPicked(true)
                    setLeftItem(undefined)
                  }
                }}
              />
            </div>
            {view === "Tasks" ? (
              <MinutesTasks
                projectId={projectId}
                filter={filter}
                focusKey={leftItem}
                onFilter={setFilter}
                onOpen={(minutesId, key) => {
                  setLeftItem(key)
                  onShow(minutesId)
                }}
              />
            ) : (
              <MinutesList
                projectId={projectId}
                behind={behind}
                place={picked?.address === address ? picked.place : undefined}
                focusId={leftId}
                takesFocus={!isPicked}
                onPlace={(place) => setPicked({ address, place })}
                onOpen={onShow}
              />
            )}
          </>
        )}
        <LeaveQuestion
          open={asking !== undefined}
          onStay={() => setAsking(undefined)}
          onLeave={() => {
            setAsking(undefined)
            asking?.go()
          }}
        />
      </SheetContent>
    </Sheet>
  )
}
