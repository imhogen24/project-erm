"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { TOO_MANY_REQUESTS } from "@/components/password/refusals"
import {
  answerChoices,
  RATING_ID,
  type PageRating as Rating,
  type RatingState,
} from "@/lib/page-rating"
import { ratePageAction } from "@/lib/page-rating-actions"

const refusals: Partial<Record<RatingState, string>> = {
  too_many: TOO_MANY_REQUESTS,
  failed: "Your answer was not counted. Try again.",
}

// "Was this page helpful?", with its three answers as one form. Without JavaScript the
// browser sends it, and the page comes back at this place with the thanks. With JavaScript
// the page stays, and says so when the connection is lost.
export function PageRating({ page }: { page: Rating["page"] }) {
  const [sent, formAction] = useActionState(
    ratePageAction,
    "asked",
    `${page}#${RATING_ID}`
  )

  const [state, setState] = useState<RatingState>(sent)
  const [isSending, setIsSending] = useState(false)
  const thanks = useRef<HTMLParagraphElement>(null)
  const wasPressed = useRef(false)
  const refusal = refusals[state]

  // The button that was pressed is gone, so the focus goes on to what took its place.
  useEffect(() => {
    if (state === "thanked" && wasPressed.current) {
      thanks.current?.focus()
    }
  }, [state])

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (isSending) {
      return
    }

    const { nativeEvent } = event

    // The button that was pressed is the answer.
    const answer = new FormData(
      event.currentTarget,
      nativeEvent instanceof SubmitEvent ? nativeEvent.submitter : null
    )

    wasPressed.current = true
    setIsSending(true)
    setState("asked")

    try {
      setState(await ratePageAction("asked", answer))
    } catch {
      setState("failed")
    } finally {
      setIsSending(false)
    }
  }

  return (
    <form
      id={RATING_ID}
      action={formAction}
      onSubmit={send}
      className="page-rating"
    >
      <input type="hidden" name="page" value={page} />
      <div
        role="group"
        aria-labelledby={`${RATING_ID}-question`}
        className="page-rating-line"
      >
        <p id={`${RATING_ID}-question`}>Was this page helpful?</p>
        {state === "thanked" ? (
          <p
            ref={thanks}
            tabIndex={-1}
            className="page-rating-thanks look-focus"
          >
            Thank you.
          </p>
        ) : (
          <div className="look-line">
            {answerChoices.map(({ answer, name }) => (
              <Button
                key={answer}
                type="submit"
                name="answer"
                value={answer}
                variant="secondary"
                aria-disabled={isSending}
              >
                {name}
              </Button>
            ))}
          </div>
        )}
      </div>
      <p role="alert" className={refusal ? "page-rating-wrong" : "sr-only"}>
        {refusal}
      </p>
    </form>
  )
}
