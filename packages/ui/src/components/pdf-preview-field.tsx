"use client"

import {
  ArrowSquareOutIcon,
  DownloadSimpleIcon,
  FileTextIcon,
} from "@phosphor-icons/react"
import { createContext, useContext, type ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@imhogen/ui/components/ui/sheet"
import {
  previewNotes,
  type PreviewStates,
} from "@imhogen/engine/fields/pdf-preview"
import type { Field } from "@imhogen/engine/tools/define-tool"

const Previews = createContext<PreviewStates>({})

// What each PDF preview shows this person, for a table that reads its rows'
// previews, such as one whose row is not needed.
export function usePreviews(): PreviewStates {
  return useContext(Previews)
}

// Hands the form what each PDF preview field shows this person, so the fields
// deep inside it need no props threaded through.
export function PdfPreviews({
  states,
  children,
}: Readonly<{ states: PreviewStates; children: ReactNode }>) {
  return <Previews.Provider value={states}>{children}</Previews.Provider>
}

// A preview field, or a table cell's preview under its own key and label.
type Props = {
  field: Pick<Extract<Field, { type: "pdfPreview" }>, "key" | "label">
  id: string
  // What the button says in place of View, such as a picked requirement's
  // ID, SR-005, which opens the tool it came from.
  text?: string
  // Drawn as the document's name, in a list of reference documents, in
  // place of a View button.
  asName?: boolean
}

// One size for every View button, a table cell's or a field's: a small
// button, so a row of them reads as a column of links rather than fields.
const viewButton = "h-9 gap-2 px-3 text-sm"

// A document in a list: its name, which opens it.
const nameButton =
  "h-auto min-h-9 w-full justify-start gap-2 px-2 py-1.5 text-left text-sm font-normal whitespace-normal"

// View opens the PDF in a panel from the right, like the client request: half
// the screen on a wide one, all of it on a phone. A phone's browser may show
// only the first page of a PDF in a page, so Open shows it whole in a new tab.
export function PdfPreviewField({
  field,
  id,
  text = "View",
  asName = false,
}: Props) {
  const state = useContext(Previews)[field.key]
  const look = asName ? nameButton : viewButton
  const shown = asName ? field.label : text

  // Nothing to show: View stays where it always is, disabled, and says why
  // only to a screen reader and on hover, so a column of View buttons lines up
  // and the reason is not repeated down every row.
  if (state?.status !== "ready") {
    const note = previewNotes[state?.status ?? "notStarted"]

    return (
      <div
        className={asName ? "flex min-w-0" : "flex shrink-0 items-center"}
        title={note}
      >
        <Button
          id={id}
          variant={asName ? "ghost" : "outline"}
          className={look}
          aria-label={`View ${field.label}`}
          aria-describedby={`${id}-note`}
          disabled
        >
          <FileTextIcon aria-hidden className="size-4 shrink-0" />
          {shown}
        </Button>
        <span id={`${id}-note`} className="sr-only">
          {note}
        </span>
      </div>
    )
  }

  const download = `${state.href}?download=1`

  return (
    <div className={asName ? "flex min-w-0" : "flex shrink-0 items-center"}>
      <Sheet>
        <SheetTrigger asChild>
          <Button
            id={id}
            variant={asName ? "ghost" : "outline"}
            className={look}
            aria-label={`View ${field.label}`}
          >
            <FileTextIcon aria-hidden className="size-4 shrink-0" />
            {shown}
          </Button>
        </SheetTrigger>
        <SheetContent
          side="right"
          className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:w-3/4 data-[side=right]:xl:w-1/2"
        >
          <SheetHeader className="border-b pr-14">
            <SheetTitle className="text-lg">{field.label}</SheetTitle>
            {/* The label usually names the document already. */}
            <SheetDescription
              className={
                field.label.includes(state.name) ? "sr-only" : "text-sm"
              }
            >
              {state.name}
            </SheetDescription>
          </SheetHeader>
          <iframe
            src={state.href}
            title={state.name}
            className="min-h-0 w-full flex-1 border-0 bg-muted"
          />
          <SheetFooter className="flex-row flex-wrap gap-3 border-t">
            <Button asChild className="h-12 gap-2 px-5">
              <a href={download} download>
                <DownloadSimpleIcon aria-hidden className="size-4" />
                Download
              </a>
            </Button>
            <Button asChild variant="outline" className="h-12 gap-2 px-5">
              <a href={state.href} target="_blank" rel="noopener noreferrer">
                <ArrowSquareOutIcon aria-hidden className="size-4" />
                Open
              </a>
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}
