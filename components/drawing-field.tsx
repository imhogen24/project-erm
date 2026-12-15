"use client"

import dynamic from "next/dynamic"
import { useContext, useEffect, useRef, useState } from "react"
import { useTheme } from "next-themes"
import { z } from "zod"
import type { ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types"

import type { CanvasHandle } from "@/components/drawing-canvas"
import { EmptyState } from "@/components/empty-state"
import { RecordUploads } from "@/components/file-cell"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import type { DrawingValue } from "@/lib/drawing-value"
import { fileReference } from "@/lib/file-reference"
import { useUploadThing } from "@/lib/uploadthing"

// Excalidraw needs the browser, so it loads only there, and only once the
// canvas is opened.
const DrawingCanvas = dynamic(() => import("@/components/drawing-canvas"), {
  ssr: false,
  loading: () => <p className="p-4 text-sm text-muted-foreground">Loading…</p>,
})

type Props = {
  id: string
  label: string
  value: DrawingValue | undefined
  recordId?: string
  // Shown to read and View only, such as to the HE or once submitted.
  readOnly: boolean
  invalid?: boolean
  describedBy?: string
  // A small canvas in a card, such as an option's picture on P4.1a: its
  // picture a thumbnail, and its empty state about a picture.
  compact?: boolean
  // A canvas in a cell of a grid, such as P4.2a's concept sketches: empty,
  // it is a small empty frame with Open canvas, as a compact one is.
  inCell?: boolean
  onChange: (value: DrawingValue | null) => void
}

// The address a file of the record opens at. `content` reads it through the
// app, such as the scene to open again.
function fileAddress(recordId: string, reference: string, content = false) {
  return `/api/files/${recordId}?ref=${encodeURIComponent(reference)}${
    content ? "&content=1" : ""
  }`
}

const blankScene = { elements: [], appState: {}, files: {} }

// The parts of a scene file the canvas opens; Excalidraw restores the rest.
const savedScene = z
  .object({
    elements: z.array(z.looseObject({})).catch([]),
    appState: z.looseObject({}).catch({}),
    files: z.record(z.string(), z.looseObject({})).catch({}),
  })
  .catch(blankScene)

// A saved scene file, as Excalidraw wrote it, as the canvas opens it.
function sceneOf(text: string): ExcalidrawInitialDataState {
  let read

  try {
    read = savedScene.parse(JSON.parse(text))
  } catch {
    read = blankScene
  }

  // SAFETY: Excalidraw wrote the file, and restores each element, its state
  // and its files when it opens them, filling in anything missing.
  return read as ExcalidrawInitialDataState
}

// A drawing field, such as P3a.3's technical process diagram: one canvas,
// shown on the page as its picture. Open canvas (or Edit) opens it full
// screen to draw and upload images into; View opens it to zoom and pan only.
export function DrawingField({
  id,
  label,
  value,
  recordId,
  readOnly,
  invalid,
  describedBy,
  compact = false,
  inCell = compact,
  onChange,
}: Props) {
  const uploads = useContext(RecordUploads)
  const { resolvedTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<string>()
  // Whether the canvas has loaded and can be saved.
  const [ready, setReady] = useState(false)
  // The scene the canvas opens with: undefined while it is read.
  const [scene, setScene] = useState<ExcalidrawInitialDataState | null>()

  // The picture just saved, shown until the page is opened again.
  const [justSaved, setJustSaved] = useState<{ image: string; url: string }>()

  // The scene just saved, so it opens again without being read back.
  const lastScene = useRef<{ scene: string; data: ExcalidrawInitialDataState }>(
    undefined
  )

  const canvas = useRef<CanvasHandle>(undefined)

  // Counts each read of a saved scene, so one abandoned never lands.
  const loading = useRef(0)

  const { startUpload } = useUploadThing("drawingFiles")

  const editable = !readOnly && uploads !== null

  useEffect(
    () => () => {
      if (justSaved) {
        URL.revokeObjectURL(justSaved.url)
      }
    },
    [justSaved]
  )

  async function openCanvas() {
    setFailed(undefined)
    canvas.current = undefined
    setReady(false)

    if (!value) {
      setScene(null)
      setOpen(true)

      return
    }

    if (lastScene.current?.scene === value.scene) {
      setScene(lastScene.current.data)
      setOpen(true)

      return
    }

    if (!recordId) {
      setFailed("The canvas could not be opened. Reload the page.")

      return
    }

    setScene(undefined)
    setOpen(true)

    // Only the latest read counts: closing or opening again drops it.
    const load = ++loading.current

    try {
      const response = await fetch(fileAddress(recordId, value.scene, true))

      if (!response.ok) {
        throw new Error(String(response.status))
      }

      const read = sceneOf(await response.text())

      if (load === loading.current) {
        setScene(read)
      }
    } catch {
      if (load === loading.current) {
        setOpen(false)
        setFailed(
          "The canvas could not be opened. Reload the page and try again."
        )
      }
    }
  }

  function close() {
    loading.current += 1
    setAsking(false)
    setOpen(false)
  }

  // Cancel asks first when something was changed.
  function cancel() {
    if (editable && canvas.current?.changed()) {
      setAsking(true)
    } else {
      close()
    }
  }

  async function save() {
    const handle = canvas.current

    if (!handle || !uploads) {
      return
    }

    setSaving(true)
    setFailed(undefined)

    try {
      const made = await handle.files()

      if (!made) {
        onChange(null)
        close()

        return
      }

      const done = await startUpload(
        [
          new File([made.scene], "technical-diagram.excalidraw.json", {
            type: "application/json",
          }),
          new File([made.image], "technical-diagram.png", {
            type: "image/png",
          }),
        ],
        uploads
      )

      const sceneFile = done?.find((file) => file.type === "application/json")
      const imageFile = done?.find((file) => file.type === "image/png")

      if (!sceneFile || !imageFile) {
        throw new Error("Upload refused")
      }

      const saved = {
        scene: fileReference(sceneFile.serverData.id),
        image: fileReference(imageFile.serverData.id),
      }

      lastScene.current = {
        scene: saved.scene,
        data: sceneOf(await made.scene.text()),
      }
      setJustSaved({
        image: saved.image,
        url: URL.createObjectURL(made.image),
      })
      onChange(saved)
      close()
    } catch {
      setFailed("The canvas was not saved. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const picture =
    value && justSaved?.image === value.image
      ? justSaved.url
      : value && recordId
        ? fileAddress(recordId, value.image)
        : undefined

  return (
    <div
      id={id}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
      className="flex flex-col gap-3"
    >
      {value ? (
        <div className="flex flex-col gap-3">
          {picture && (
            // eslint-disable-next-line @next/next/no-img-element -- a private file through the app, never optimised
            <img
              src={picture}
              alt={label}
              className={
                compact
                  ? "h-32 w-full object-contain"
                  : "h-auto w-full object-contain"
              }
            />
          )}
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size={compact ? "sm" : "default"}
              aria-label={
                compact ? `${editable ? "Edit" : "View"} ${label}` : undefined
              }
              onClick={openCanvas}
            >
              {editable ? "Edit" : "View"}
            </Button>
          </div>
        </div>
      ) : inCell ? (
        // Empty in a cell: the frame its picture will fill, and Open canvas
        // where Edit will be, with no words repeated down every cell.
        <div className="flex flex-col gap-3">
          <div className="drawing-empty">
            <span className="sr-only">No picture yet</span>
          </div>
          {editable && (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Open canvas for ${label}`}
                onClick={openCanvas}
              >
                Open canvas
              </Button>
            </div>
          )}
        </div>
      ) : editable ? (
        <EmptyState
          size="inline"
          drawing="gear"
          title="Nothing drawn yet"
          action={
            <Button type="button" onClick={openCanvas}>
              Open canvas
            </Button>
          }
        />
      ) : (
        <EmptyState size="inline" drawing="gear" title="Nothing drawn yet" />
      )}
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {failed}
        </p>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            cancel()
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="flex h-dvh w-screen max-w-none flex-col gap-0 rounded-none p-0 ring-0 sm:max-w-none"
          onEscapeKeyDown={(event) => event.preventDefault()}
        >
          <div className="flex items-center gap-2 border-b border-border p-2 sm:p-3">
            <div className="min-w-0 flex-1">
              <DialogTitle className="truncate text-sm">{label}</DialogTitle>
              <DialogDescription className="sr-only">
                {editable
                  ? "Draw, or upload an image with the image tool, then save and close."
                  : "Zoom and pan to read the drawing."}
              </DialogDescription>
            </div>
            {editable ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={cancel}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={saving || !ready || scene === undefined}
                  onClick={save}
                >
                  {saving ? "Saving…" : "Save and close"}
                </Button>
              </>
            ) : (
              <Button type="button" variant="outline" onClick={close}>
                Close
              </Button>
            )}
          </div>
          {failed && open && (
            <p role="alert" className="px-3 py-2 text-sm text-destructive">
              {failed}
            </p>
          )}
          <div className="relative min-h-0 flex-1">
            {scene !== undefined && (
              <DrawingCanvas
                scene={scene}
                readOnly={!editable || saving}
                theme={resolvedTheme === "dark" ? "dark" : "light"}
                onReady={(handle) => {
                  canvas.current = handle
                  setReady(true)
                }}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Throw away your changes?</AlertDialogTitle>
            <AlertDialogDescription>
              The canvas keeps what was last saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep drawing</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={close}>
              Throw away
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
