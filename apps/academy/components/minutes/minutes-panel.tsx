"use client"

import { useRef, useState } from "react"

import { LeaveQuestion } from "@imhogen/ui/components/leave-guard"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@imhogen/ui/components/ui/sheet"
import { MinutesDraft } from "@/components/minutes/minutes-draft"
import { MinutesList, type Place } from "@/components/minutes/minutes-list"
import type { Behind } from "@/lib/minutes/shown"

// Where the focus goes once the panel closes: its button in the menu, or the phone's
// Menu. With the sidebar closed, the button that opens it again. Only one of them is on
// the screen.
const RETURNS_TO =
  '[data-minutes-button], [data-nav-menu], [data-sidebar-toggle="open"]'

function giveFocusBack() {
  Array.from(document.querySelectorAll<HTMLElement>(RETURNS_TO))
    .find((element) => element.getClientRects().length > 0)
    ?.focus({ preventScroll: true })
}

// Saves what is typed in the draft that is open. False when that failed.
export type SaveFirst = () => Promise<boolean>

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
  const [asking, setAsking] = useState<{ go: () => void }>()
  // The phase picked on this page.
  const [picked, setPicked] = useState<{ address: string; place: Place }>()
  // The draft just left for the list, whose row takes the focus.
  const [leftId, setLeftId] = useState<string>()

  async function leave(go: () => void) {
    if (saveFirstRef.current && !(await saveFirstRef.current())) {
      setAsking({ go })
    } else {
      go()
    }
  }

  function toList() {
    setLeftId(openId)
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
          giveFocusBack()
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
            saveFirstRef={saveFirstRef}
            onBack={() => void leave(toList)}
            onDeleted={() => onShow(undefined)}
          />
        ) : (
          <MinutesList
            projectId={projectId}
            behind={behind}
            place={picked?.address === address ? picked.place : undefined}
            focusId={leftId}
            onPlace={(place) => setPicked({ address, place })}
            onOpen={onShow}
          />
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
