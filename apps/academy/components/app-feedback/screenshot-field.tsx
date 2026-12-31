"use client"

import { PaperclipIcon, XIcon } from "@phosphor-icons/react"
import { useEffect, useId, useRef, useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"
import {
  feedbackMessages,
  isScreenshotType,
  SCREENSHOT_BYTES,
  SCREENSHOT_TYPES,
} from "@/lib/app-feedback"
import { isUploadRefusal } from "@/lib/screen-refusals"
import { uploadScreenshot } from "@/lib/upload-files"

// The app's own words for why an upload was refused. Any other failure is the connection's.
const isOwnWords = (message: string) =>
  isUploadRefusal(message) ||
  message === feedbackMessages.tooMany ||
  message === feedbackMessages.picture

const isPicture = ({ type, name, size }: File) =>
  (type === "" ? /\.(png|jpe?g|webp)$/i.test(name) : isScreenshotType(type)) &&
  size <= SCREENSHOT_BYTES

// One picture: Attach, how much of it was sent, then its name with Remove. The picture is
// kept once it was sent, and `onChange` gets its ID, or nothing once it is taken off.
export function ScreenshotField({
  label,
  error,
  onChange,
  onSending,
}: {
  label: string
  // What the server says is wrong with the picture that was sent.
  error?: string
  onChange: (fileId: string) => void
  onSending: (isSending: boolean) => void
}) {
  const id = useId()
  const errorId = `${id}-error`
  const [name, setName] = useState<string>()
  // Left out once it arrived.
  const [percent, setPercent] = useState<number>()
  const [problem, setProblem] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  const attach = useRef<HTMLButtonElement>(null)
  const remove = useRef<HTMLButtonElement>(null)
  // The one that counts: an upload that was taken off changes nothing when it ends.
  const latest = useRef(0)
  // The button in the place of the one that was pressed gets the focus.
  const hasPressed = useRef(false)

  useEffect(() => {
    if (hasPressed.current) {
      hasPressed.current = false
      ;(name === undefined ? attach : remove).current?.focus()
    }
  }, [name])

  useEffect(
    () => () => {
      latest.current += 1
    },
    []
  )

  async function send(file: File) {
    setProblem(undefined)

    if (!isPicture(file)) {
      setProblem(feedbackMessages.picture)

      return
    }

    latest.current += 1

    const turn = latest.current
    const isLatest = () => turn === latest.current

    hasPressed.current = true
    setName(file.name)
    setPercent(0)
    onSending(true)

    try {
      const sent = await uploadScreenshot(file, (now) => {
        if (isLatest()) {
          setPercent(now)
        }
      })

      if (isLatest()) {
        setPercent(undefined)
        onChange(sent.id)
        onSending(false)
      }
    } catch (failure) {
      if (isLatest()) {
        const words = failure instanceof Error ? failure.message : ""

        // Only when the keyboard is on Remove, which goes: somebody may type elsewhere.
        hasPressed.current = document.activeElement === remove.current
        setName(undefined)
        setPercent(undefined)
        setProblem(isOwnWords(words) ? words : feedbackMessages.upload)
        onSending(false)
      }
    }
  }

  const wrong = problem ?? error

  return (
    <Field data-invalid={wrong !== undefined}>
      <span aria-hidden className="look-label">
        {label}
      </span>
      <div role="group" aria-label={label} className="look-line">
        <input
          ref={input}
          type="file"
          hidden
          accept={SCREENSHOT_TYPES.join(",")}
          onChange={({ target }) => {
            const file = target.files?.[0]

            // The same picture can be chosen again after a failure.
            target.value = ""

            if (file) {
              void send(file)
            }
          }}
        />
        {name === undefined ? (
          <Button
            ref={attach}
            type="button"
            variant="secondary"
            aria-invalid={wrong !== undefined}
            aria-describedby={wrong === undefined ? undefined : errorId}
            onClick={() => input.current?.click()}
          >
            <PaperclipIcon aria-hidden />
            Attach
          </Button>
        ) : (
          <>
            <span className="look-ink-full min-w-0 [overflow-wrap:anywhere]">
              {name}
            </span>
            {percent !== undefined && (
              <span className="tabular-nums">{percent}%</span>
            )}
            <Button
              ref={remove}
              type="button"
              variant="ghost"
              aria-label={`Remove ${name}`}
              aria-describedby={wrong === undefined ? undefined : errorId}
              onClick={() => {
                latest.current += 1
                hasPressed.current = true
                setName(undefined)
                setPercent(undefined)
                onChange("")
                onSending(false)
              }}
            >
              <XIcon aria-hidden />
              Remove
            </Button>
          </>
        )}
      </div>
      <span role="status" className="sr-only">
        {name !== undefined &&
          (percent === undefined ? `${name} is attached` : `Sending ${name}`)}
      </span>
      {wrong !== undefined && (
        <FieldError id={errorId} errors={[{ message: wrong }]} />
      )}
    </Field>
  )
}
