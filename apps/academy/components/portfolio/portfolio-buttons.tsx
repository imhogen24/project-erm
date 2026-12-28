"use client"

import { useEffect, useRef, useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { AskFirst } from "@/components/ask-first"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { focusFirstOf } from "@/lib/focus"
import {
  hideMyNameAction,
  sharePortfolioAction,
  showMyNameAction,
  stopSharingAction,
} from "@/lib/portfolio-actions"

const SHARE_ID = "share-portfolio"

const STOP_ID = "stop-sharing-portfolio"

// Also in the page, a Server Component.
const VIEW_PAGE_ID = "view-portfolio"

const SHOW_NAME_ID = "show-my-name"

const HIDE_NAME_ID = "hide-my-name"

export function SharePortfolio({ projectId }: { projectId: string }) {
  return (
    <AskFirst
      trigger={<Button id={SHARE_ID}>Share</Button>}
      title="Share this page?"
      consequence="Anyone with the link can see it without signing in. Check that the text and pictures name nobody who has not agreed, and no company that wants to stay private."
      keep="Keep it private"
      button="Share"
      busyButton="Sharing…"
      variant="default"
      run={() => sharePortfolioAction(projectId)}
      focusAfter={STOP_ID}
      readAgain
    />
  )
}

export function StopSharing({
  projectId,
  mayShare,
}: {
  projectId: string
  // Whether Share takes its place, or the button is simply gone.
  mayShare: boolean
}) {
  return (
    <AskFirst
      trigger={
        <Button id={STOP_ID} variant="secondary">
          Stop sharing
        </Button>
      }
      title="Stop sharing this page?"
      consequence="The link stops working for everyone outside the project."
      keep="Keep sharing"
      button="Stop sharing"
      busyButton="Stopping…"
      run={() => stopSharingAction(projectId)}
      focusAfter={mayShare ? SHARE_ID : VIEW_PAGE_ID}
      readAgain
    />
  )
}

// The button in a person's own row. Showing a name asks first, and says exactly what
// will appear. Hiding it needs no question.
export function OwnName({
  projectId,
  isShown,
  shownAs,
}: {
  projectId: string
  isShown: boolean
  // "Kojo Asare, CAD & Drafting Specialist".
  shownAs: string
}) {
  const [isHiding, setIsHiding] = useState(false)
  const [message, setMessage] = useState<string>()
  const hasHidden = useRef(false)

  // Once Show my name is there in place of the button that had the focus.
  useEffect(() => {
    if (!isShown && hasHidden.current) {
      hasHidden.current = false
      focusFirstOf([SHOW_NAME_ID])
    }
  }, [isShown])

  // A supervisor who is no longer confirmed may hide their name and not show it again, so
  // the button goes with its column.
  useEffect(
    () => () => {
      if (hasHidden.current) {
        focusFirstOf([SHOW_NAME_ID, VIEW_PAGE_ID])
      }
    },
    []
  )

  async function hide() {
    setMessage(undefined)
    setIsHiding(true)
    hasHidden.current = true

    // A lost connection throws.
    const result = await hideMyNameAction(projectId).catch(() => undefined)

    setIsHiding(false)

    if (result?.status !== "saved") {
      hasHidden.current = false
      setMessage(result?.message ?? NOT_SAVED)
    }
  }

  if (!isShown) {
    return (
      <AskFirst
        trigger={
          <Button id={SHOW_NAME_ID} variant="secondary" className="w-fit">
            Show my name
          </Button>
        }
        title="Show your name on the page?"
        consequence={`${shownAs}. Anyone with the link can see it while the page is shared.`}
        keep="Keep it off"
        button="Show my name"
        busyButton="Saving…"
        variant="default"
        run={() => showMyNameAction(projectId)}
        focusAfter={HIDE_NAME_ID}
        readAgain
      />
    )
  }

  return (
    <>
      {/* It keeps the focus while it is saved, so it is not disabled. */}
      <Button
        id={HIDE_NAME_ID}
        variant="secondary"
        className="w-fit aria-disabled:opacity-50"
        aria-disabled={isHiding}
        onClick={() => {
          if (!isHiding) {
            void hide()
          }
        }}
      >
        {isHiding ? "Saving…" : "Hide my name"}
      </Button>
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </>
  )
}
