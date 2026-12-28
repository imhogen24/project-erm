"use client"

import { createContext, useContext, useEffect, useRef, useState } from "react"
import {
  FileTextIcon,
  ImageIcon,
  UploadSimpleIcon,
  XIcon,
} from "@phosphor-icons/react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@imhogen/ui/components/ui/dialog"
import { Input } from "@imhogen/ui/components/ui/input"
import { fileIdOf, fileReference } from "@imhogen/engine/fields/file-reference"
import {
  UploadRefusedError,
  useFileAddress,
  useRecordApp,
  type UploadTarget,
} from "@imhogen/ui/components/record-app"

// The project and tool a record screen is for, so a file cell can upload
// straight onto it. Without it, a cell only takes a link.
export const RecordUploads = createContext<UploadTarget | null>(null)

type Props = {
  id: string
  value: string
  recordId?: string
  // The file types the upload offers, such as "application/pdf".
  accept?: string
  // Opens the file but cannot remove it, such as a contract already sent.
  readOnly?: boolean
  // Takes only a PNG or JPG, shown as a small preview that opens large,
  // such as D6.5.2a's component pictures. `label` names it.
  picture?: boolean
  // Takes large pictures, up to 128MB, such as RND.D1.3's TIFF and PSD
  // renders.
  large?: boolean
  label?: string
  invalid?: boolean
  describedBy?: string
  onChange: (value: string) => void
}

// Pictures just uploaded on this page, by their reference, shown from this
// device until the record has been saved and the file opens through the
// app. Kept by reference, not in a cell, so a picture keeps its preview
// when the rows above it are removed; each is let go when it is removed.
const localPictures = new Map<string, string>()

// Each picture type a column may take: what it is called, and the file
// endings a browser that can't tell a file's type is matched by, in the
// order a message names them.
const pictureKinds = [
  ["image/jpeg", "JPG", [".jpg", ".jpeg"]],
  ["image/png", "PNG", [".png"]],
  ["image/webp", "WebP", [".webp"]],
  ["image/tiff", "TIFF", [".tif", ".tiff"]],
  ["image/vnd.adobe.photoshop", "PSD", [".psd"]],
] as const

// The picture types named in a message, such as "JPG, PNG, or WebP".
function pictureNames(allowed: readonly string[]) {
  const names = pictureKinds.flatMap(([kind, name]) =>
    allowed.includes(kind) ? [name] : []
  )

  return names.length > 2
    ? `${names.slice(0, -1).join(", ")}, or ${names.at(-1)}`
    : names.join(" or ")
}

// What a stored reference is called before its file's own name is known.
function nameOf(reference: string): string {
  if (fileIdOf(reference)) {
    return "Uploaded file"
  }

  return URL.canParse(reference) ? new URL(reference).hostname : reference
}

// A file in a table: a link pasted in, or a photo, video or PDF uploaded into
// the ERM. Once set, it opens through the record, and can be removed while the
// record is being written.
export function FileCell({
  id,
  value,
  recordId,
  accept = "image/*,video/*,application/pdf",
  readOnly = false,
  picture = false,
  large = false,
  label = "Picture",
  invalid,
  describedBy,
  onChange,
}: Props) {
  const uploads = useContext(RecordUploads)
  const input = useRef<HTMLInputElement>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [progress, setProgress] = useState<number>()
  const [failed, setFailed] = useState<string>()
  const uploadButton = useRef<HTMLButtonElement>(null)
  const removeButton = useRef<HTMLButtonElement>(null)
  const hasPressed = useRef(false)

  // The button that was pressed goes with what the cell held, so the focus goes on to the
  // one in its place, unless the person is somewhere else by now.
  useEffect(() => {
    if (hasPressed.current) {
      hasPressed.current = false

      if (document.activeElement === document.body) {
        const next = value ? removeButton : uploadButton

        next.current?.focus()
      }
    }
  }, [value])

  const { upload: uploadTo } = useRecordApp()
  const fileAddress = useFileAddress()

  async function upload(chosen: File | undefined) {
    if (!chosen || !uploads) {
      return
    }

    // A browser that can't tell a file's type leaves it empty, so the name
    // decides. A column that takes only certain files refuses anything else,
    // even when the picker was switched to all files.
    const name = chosen.name.toLowerCase()

    const allowed = accept
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)

    const matches = allowed.some((kind) => {
      if (kind.endsWith("/*")) {
        return chosen.type.startsWith(kind.slice(0, -1))
      }

      if (chosen.type) {
        return chosen.type === kind
      }

      return (
        (kind === "application/pdf" && name.endsWith(".pdf")) ||
        pictureKinds.some(
          ([picture, , endings]) =>
            kind === picture && endings.some((ending) => name.endsWith(ending))
        ) ||
        (kind === "video/mp4" && name.endsWith(".mp4")) ||
        (kind === "video/quicktime" && name.endsWith(".mov"))
      )
    })

    if (!matches) {
      if (accept === "application/pdf") {
        setFailed("Upload a PDF file.")
      } else if (allowed.every((kind) => kind.startsWith("image/"))) {
        setFailed(`Upload an image file (${pictureNames(allowed)}).`)
      } else if (allowed.every((kind) => kind.startsWith("video/"))) {
        setFailed("Upload a video file (MP4 or MOV).")
      } else {
        setFailed("This file type is not accepted.")
      }

      return
    }

    setFailed(undefined)
    setProgress(0)

    try {
      const done = await uploadTo(
        large ? "large" : "file",
        [chosen],
        uploads,
        setProgress
      )

      const file = done[0]

      if (!file) {
        throw new Error("Upload refused")
      }

      const reference = fileReference(file.id)

      setNames((known) => ({ ...known, [reference]: file.name }))

      if (picture) {
        localPictures.set(reference, URL.createObjectURL(chosen))
      }

      hasPressed.current = true
      onChange(reference)
    } catch (error) {
      setFailed(
        error instanceof UploadRefusedError
          ? error.message
          : picture
            ? "The upload did not finish. Use a JPG, PNG, or WebP image, and try again."
            : large
              ? `The upload did not finish. Use a ${pictureNames(
                  accept.split(",").map((kind) => kind.trim())
                )} file up to 128MB, and try again.`
              : "The upload did not finish. Use a photo, PDF (16MB) or video (64MB), and try again."
      )
    } finally {
      setProgress(undefined)
    }
  }

  if (value && picture) {
    return (
      <PictureCell
        id={id}
        label={label}
        source={
          localPictures.get(value) ??
          (recordId ? fileAddress(recordId, value) : undefined)
        }
        readOnly={readOnly}
        onRemove={() => {
          const shown = localPictures.get(value)

          if (shown) {
            URL.revokeObjectURL(shown)
            localPictures.delete(value)
          }

          hasPressed.current = true
          onChange("")
        }}
      />
    )
  }

  if (value) {
    return (
      <div className="flex min-h-12 items-center gap-2">
        <FileTextIcon aria-hidden className="size-5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-sm">
          {names[value] ?? nameOf(value)}
        </span>
        {recordId && (
          <Button asChild variant="outline" size="sm">
            <a
              href={fileAddress(recordId, value)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open<span className="sr-only"> {names[value] ?? "file"}</span>
            </a>
          </Button>
        )}
        {!readOnly && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            ref={removeButton}
            aria-label="Remove the file"
            onClick={() => {
              hasPressed.current = true
              onChange("")
            }}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </div>
    )
  }

  const uploading = progress !== undefined

  // Nothing uploaded, to someone who can't upload: a dash, as any empty
  // answer.
  if (readOnly || (picture && !uploads)) {
    return <span className="flex min-h-12 items-center text-base">-</span>
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-2">
        {!picture && (
          <Input
            id={id}
            type="url"
            placeholder="https://"
            aria-invalid={invalid ? true : undefined}
            aria-describedby={describedBy}
            className="h-12 min-w-0 flex-1"
            onBlur={(event) => {
              if (event.target.value.trim()) {
                onChange(event.target.value.trim())
              }
            }}
          />
        )}
        {uploads && (
          <>
            <input
              ref={input}
              type="file"
              accept={
                picture && accept === "image/*,video/*,application/pdf"
                  ? "image/png,image/jpeg,image/webp"
                  : picture
                    ? accept
                    : accept
              }
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                const chosen = event.target.files?.[0]

                event.target.value = ""
                void upload(chosen)
              }}
            />
            <Button
              ref={uploadButton}
              id={picture ? id : undefined}
              type="button"
              variant="outline"
              className="h-12 shrink-0"
              disabled={uploading}
              aria-invalid={picture && invalid ? true : undefined}
              aria-describedby={picture ? describedBy : undefined}
              onClick={() => input.current?.click()}
            >
              <UploadSimpleIcon aria-hidden />
              {uploading ? `${progress}%` : "Upload"}
            </Button>
          </>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {failed}
        </p>
      )}
    </div>
  )
}

// A picture in a table: a small preview on a white ground, whole and never
// cropped, that opens large, and a Remove button while it can change.
function PictureCell({
  id,
  label,
  source,
  readOnly,
  onRemove,
}: {
  id: string
  label: string
  source?: string
  readOnly: boolean
  onRemove: () => void
}) {
  const [looking, setLooking] = useState(false)
  const preview = useRef<HTMLButtonElement>(null)

  return (
    <div className="flex items-start gap-2">
      <button
        ref={preview}
        id={id}
        type="button"
        data-size="thumb"
        className="drawing-preview"
        aria-label={`View ${label}`}
        disabled={!source}
        onClick={() => setLooking(true)}
      >
        {source ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private file through the app, never optimised
          <img src={source} alt="" />
        ) : (
          <ImageIcon aria-hidden className="size-6 text-muted-foreground" />
        )}
      </button>
      {!readOnly && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${label}`}
          onClick={onRemove}
        >
          <XIcon aria-hidden />
        </Button>
      )}
      <Dialog open={looking} onOpenChange={setLooking}>
        <DialogContent
          showCloseButton={false}
          className="flex h-dvh w-screen max-w-none flex-col gap-0 rounded-none p-0 ring-0 sm:h-[min(52rem,88dvh)] sm:w-[min(80rem,94vw)] sm:max-w-none sm:border sm:border-border"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            preview.current?.focus()
          }}
        >
          <div className="flex items-center gap-2 border-b border-border p-2 sm:p-3">
            <DialogTitle className="min-w-0 flex-1 truncate text-sm">
              {label}
            </DialogTitle>
            <DialogDescription className="sr-only">
              The picture, as large as fits.
            </DialogDescription>
            <Button
              type="button"
              variant="outline"
              onClick={() => setLooking(false)}
            >
              Close
            </Button>
          </div>
          <div className="drawing-large min-h-0 flex-1">
            {source && (
              // eslint-disable-next-line @next/next/no-img-element -- a private file through the app, never optimised
              <img src={source} alt={label} />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
