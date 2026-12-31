"use client"

import { useKeptHere } from "@/components/kept-pages/kept-here"
import { LookKeptMenu } from "@/components/look/kept-menu"
import { LookOpenStrip } from "@/components/look/open-strip"
import { LookPin } from "@/components/look/pin"
import { pageId } from "@/lib/kept-pages"

// The three places of the frame that show what a person keeps, each its part of the look with
// what the open page knows (KeptPagesHere).

export function OpenStrip() {
  const { open, current, openPage, closePage } = useKeptHere()

  return (
    <LookOpenStrip
      pages={open}
      current={current}
      onOpen={openPage}
      onClose={closePage}
      className="look-open-frame"
    />
  )
}

export function KeptMenu() {
  const { open, current, page, pins, openPage, closePage, unpin } =
    useKeptHere()

  return (
    <LookKeptMenu
      pins={pins}
      onUnpin={unpin}
      pages={open}
      current={current ?? (page && pageId(page))}
      onOpen={openPage}
      onClose={closePage}
    />
  )
}

// On a page no menu has, such as Start new project, there is nothing to pin.
export function PinButton() {
  const { page, isPinned, reason, isRefused, pressPin } = useKeptHere()

  return (
    page && (
      <LookPin
        isPinned={isPinned}
        reason={reason}
        isRefused={isRefused}
        onPress={pressPin}
      />
    )
  )
}
