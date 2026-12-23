"use client"

import {
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react"

import { RecordUploads } from "@imhogen/ui/components/file-cell"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@imhogen/ui/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import type { OnSiteInput } from "@imhogen/engine/fields/on-site-signature"
import { useRecordApp } from "@imhogen/ui/components/record-app"

type Props = {
  // The signature being given, such as D11.1's Driver Signature.
  label: string
  open: boolean
  // What the name starts on, such as the Driver Name typed in the form.
  startName: string
  pending: boolean
  onCancel: () => void
  onSign: (signed: OnSiteInput) => void
}

const INK = "#000000"

// A signature given by someone without an account on this screen, such as
// D11.1's driver: they draw it with a finger, pen or mouse on a white pad and
// their name is typed. Save signature uploads the drawing as a PNG and hands
// its reference and the name on; nothing is kept until then.
export function OnSiteSignaturePad({
  label,
  open,
  startName,
  pending,
  onCancel,
  onSign,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-base">{label}</DialogTitle>
        </DialogHeader>
        {/* Mounted afresh each time it opens, so the pad starts blank and
            the name starts on what the form holds. */}
        {open && (
          <Pad
            label={label}
            startName={startName}
            pending={pending}
            onCancel={onCancel}
            onSign={onSign}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Pad({
  label,
  startName,
  pending,
  onCancel,
  onSign,
}: Omit<Props, "open">) {
  const uploads = useContext(RecordUploads)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [name, setName] = useState(startName)
  const [drawn, setDrawn] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<string>()

  // Whether the pad is still open: an upload that finishes after it was
  // closed signs nothing.
  const open = useRef(true)

  useEffect(() => {
    open.current = true

    return () => {
      open.current = false
    }
  }, [])

  const { upload } = useRecordApp()

  // The pad is drawn at the screen's pixel density on white, so the saved
  // picture is sharp and reads the same on a dark screen and in the PDF.
  function sized(element: HTMLCanvasElement | null) {
    canvas.current = element

    if (!element || element.width === element.clientWidth * ratio()) {
      return
    }

    element.width = element.clientWidth * ratio()
    element.height = element.clientHeight * ratio()
    clear()
  }

  function ratio() {
    return Math.max(1, Math.round(window.devicePixelRatio || 1))
  }

  function context() {
    return canvas.current?.getContext("2d") ?? null
  }

  function clear() {
    const pad = context()

    if (!pad || !canvas.current) {
      return
    }

    pad.fillStyle = "#ffffff"
    pad.fillRect(0, 0, canvas.current.width, canvas.current.height)
    setDrawn(false)
  }

  function pointOf(event: PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect()

    return {
      x: (event.clientX - box.left) * ratio(),
      y: (event.clientY - box.top) * ratio(),
    }
  }

  function stroke(to: { x: number; y: number }) {
    const pad = context()
    const from = last.current ?? to

    if (!pad) {
      return
    }

    pad.strokeStyle = INK
    pad.fillStyle = INK
    pad.lineWidth = 2.5 * ratio()
    pad.lineCap = "round"
    pad.lineJoin = "round"
    pad.beginPath()
    pad.moveTo(from.x, from.y)
    pad.lineTo(to.x + (from === to ? 0.01 : 0), to.y)
    pad.stroke()
    last.current = to
    setDrawn(true)
  }

  async function save() {
    const element = canvas.current

    if (!element || !uploads || !drawn || name.trim() === "") {
      return
    }

    setSaving(true)
    setFailed(undefined)

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        element.toBlob(resolve, "image/png")
      )

      if (!blob) {
        throw new Error("The pad could not be read")
      }

      const done = await upload(
        "file",
        [new File([blob], "signature.png", { type: "image/png" })],
        uploads
      )

      const file = done[0]

      if (!file) {
        throw new Error("Upload refused")
      }

      if (!open.current) {
        return
      }

      onSign({
        name: name.trim(),
        drawing: fileReference(file.id),
      })
    } catch {
      setFailed("The signature did not save. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const busy = pending || saving

  return (
    <div className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="on-site-name">Name</FieldLabel>
        <Input
          id="on-site-name"
          value={name}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          className="h-12 text-base md:text-base"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="on-site-pad">Signature</FieldLabel>
        <canvas
          id="on-site-pad"
          ref={sized}
          role="img"
          aria-label={`${label} pad`}
          className="signature-pad"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            last.current = null
            stroke(pointOf(event))
          }}
          onPointerMove={(event) => {
            if (last.current) {
              stroke(pointOf(event))
            }
          }}
          onPointerUp={() => {
            last.current = null
          }}
          onPointerCancel={() => {
            last.current = null
          }}
        />
        {failed && <FieldError>{failed}</FieldError>}
      </Field>
      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          disabled={busy || !drawn}
          onClick={clear}
        >
          Clear
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          disabled={busy || !drawn || name.trim() === ""}
          onClick={() => void save()}
        >
          Save signature
        </Button>
      </DialogFooter>
    </div>
  )
}
