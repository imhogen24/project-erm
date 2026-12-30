"use client"

import { useRef, useState } from "react"
import { flushSync } from "react-dom"

import { Badge } from "@imhogen/ui/components/ui/badge"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@imhogen/ui/components/ui/dialog"
import { LookButton } from "@/components/look/look-button"
import type { ReportPage } from "@/components/website/report-pages"

// The sample report, one page at a time on a white sheet.
export function SampleReport({ pages }: { pages: ReportPage[] }) {
  const [at, setAt] = useState(0)
  const previous = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)

  const last = pages.length - 1
  const page = pages[at]!

  // At either end the button that was pressed goes off, and the keyboard goes on at
  // the other one.
  function turnTo(index: number) {
    flushSync(() => setAt(index))

    if (index === 0) {
      next.current?.focus()
    } else if (index === last) {
      previous.current?.focus()
    }
  }

  return (
    <Dialog
      onOpenChange={(isOpen) => {
        if (isOpen) {
          setAt(0)
        }
      }}
    >
      <DialogTrigger asChild>
        <LookButton tone="first" aria-label="Preview a sample report">
          Preview
        </LookButton>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="flex h-dvh w-screen max-w-none flex-col gap-0 rounded-none p-0 text-sm ring-0 sm:h-[min(52rem,88dvh)] sm:w-[min(60rem,94vw)] sm:max-w-none sm:border sm:border-border"
      >
        <DialogTitle className="border-b px-4 py-3 pe-12 text-base">
          Sample report
        </DialogTitle>
        <div
          key={at}
          role="group"
          aria-label={page.name}
          // Scrolled with the arrow keys once it is taller than the dialog.
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto bg-muted p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset sm:p-8"
        >
          <div className="report-page flex min-h-full flex-col gap-6 p-5 sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">{page.name}</h3>
              <Badge variant="outline">Sample</Badge>
            </div>
            {page.content}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
          <Button
            ref={previous}
            variant="secondary"
            disabled={at === 0}
            onClick={() => turnTo(at - 1)}
          >
            Previous
          </Button>
          <p role="status" className="text-sm tabular-nums">
            Page {at + 1} of {pages.length}
          </p>
          <Button
            ref={next}
            variant="secondary"
            disabled={at === last}
            onClick={() => turnTo(at + 1)}
          >
            Next
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
