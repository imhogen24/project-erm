"use client"

import { useEffect, useRef, useState } from "react"

import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { AskFirst } from "@/components/ask-first"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { Line } from "@/components/table-line"
import { focusFirstOf } from "@/lib/focus"
import {
  agreeToReuseAction,
  takeBackReuseAction,
} from "@/lib/portfolio-actions"
import type { TemplateReuse } from "@/lib/portfolio"

const AGREE_ID = "agree-to-reuse"

const TAKE_BACK_ID = "take-back-reuse"

// A student's own choice. Agreeing asks first, and taking it back needs no question.
function OwnChoice({
  projectId,
  hasAgreed,
}: {
  projectId: string
  hasAgreed: boolean
}) {
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<string>()
  const hasTakenBack = useRef(false)

  // Once Agree is there in place of the button that had the focus.
  useEffect(() => {
    if (!hasAgreed && hasTakenBack.current) {
      hasTakenBack.current = false
      focusFirstOf([AGREE_ID])
    }
  }, [hasAgreed])

  async function takeBack() {
    setMessage(undefined)
    setIsSaving(true)
    hasTakenBack.current = true

    // A lost connection throws.
    const result = await takeBackReuseAction(projectId).catch(() => undefined)

    setIsSaving(false)

    if (result?.status !== "saved") {
      hasTakenBack.current = false
      setMessage(result?.message ?? NOT_SAVED)
    }
  }

  if (!hasAgreed) {
    return (
      <AskFirst
        trigger={
          <Button id={AGREE_ID} className="w-fit">
            Agree
          </Button>
        }
        title="Let IMHOGEN reuse this work?"
        consequence="Names and the data of a host company are removed first. Nothing is used until every student on the team agrees. You can take it back until a template is made."
        keep="Not now"
        button="Agree"
        busyButton="Saving…"
        variant="default"
        run={() => agreeToReuseAction(projectId)}
        focusAfter={TAKE_BACK_ID}
        readAgain
      />
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {/* It keeps the focus while it is saved, so it is not disabled. */}
      <Button
        id={TAKE_BACK_ID}
        variant="secondary"
        className="w-fit aria-disabled:opacity-50"
        aria-disabled={isSaving}
        onClick={() => {
          if (!isSaving) {
            void takeBack()
          }
        }}
      >
        {isSaving ? "Saving…" : "Take back"}
      </Button>
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </div>
  )
}

// Whether IMHOGEN may use the work as a template. It says how many agreed, and never who
// did not.
export function TemplateReuseBox({
  projectId,
  reuse: { agreed, students, mine },
}: {
  projectId: string
  reuse: TemplateReuse
}) {
  return (
    <TableBox title="Reuse as a template">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Line>
            IMHOGEN may use this work as a template for other students
          </Line>
          <div role="status">
            <Line quiet>
              {agreed} of {students} {students === 1 ? "student" : "students"}{" "}
              agreed
            </Line>
          </div>
        </div>
        {mine !== undefined && (
          <OwnChoice projectId={projectId} hasAgreed={mine} />
        )}
      </div>
    </TableBox>
  )
}
