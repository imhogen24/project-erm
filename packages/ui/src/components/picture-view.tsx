"use client"

import { useRef, useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@imhogen/ui/components/ui/dialog"

// A picture from an address the app gives, which opens large when it is pressed, as a
// drawing's preview does (DrawingField). `label` says what it shows: its name for a
// screen reader and the title once it is open.
export function PictureView({
  src,
  label,
  size,
}: {
  src: string
  label: string
  // Left out, it is as wide as its box.
  size?: "small" | "thumb"
}) {
  const [isOpen, setIsOpen] = useState(false)
  const preview = useRef<HTMLButtonElement>(null)

  return (
    <>
      <button
        ref={preview}
        type="button"
        data-size={size}
        className="drawing-preview"
        aria-label={`View ${label}`}
        onClick={() => setIsOpen(true)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a private file through the app, never optimised */}
        <img src={src} alt="" />
      </button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          showCloseButton={false}
          className="flex h-dvh w-screen max-w-none flex-col gap-0 rounded-none p-0 ring-0 sm:h-[min(52rem,88dvh)] sm:w-[min(80rem,94vw)] sm:max-w-none sm:border sm:border-border"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            preview.current?.focus()
          }}
        >
          <div className="flex items-center gap-2 border-b border-border p-2 sm:p-3">
            <DialogTitle className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
              {label}
            </DialogTitle>
            <DialogDescription className="sr-only">
              The picture, as large as fits.
            </DialogDescription>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsOpen(false)}
            >
              Close
            </Button>
          </div>
          <div className="drawing-large min-h-0 flex-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private file through the app, never optimised */}
            <img src={src} alt={label} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
