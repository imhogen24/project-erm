"use client"

import { DownloadSimpleIcon } from "@phosphor-icons/react"
import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { cn } from "@imhogen/ui/lib/utils"

const FAILED = "The PDF could not be made. Try again."

// The name the server gave the file, or nothing when it gave none.
const nameIn = (disposition: string | null) =>
  /filename\*=UTF-8''([^;]+)/.exec(disposition ?? "")?.[1]

// Downloads a PDF that takes a while to make, and says so meanwhile. The button keeps the
// focus while it is busy, so it is not `disabled`.
export function ThesisDownload({
  href,
  label = "Export PDF",
  before,
  className,
}: {
  href: string
  label?: string
  // Saves what was typed first. Gives what is said when that failed.
  before?: () => Promise<string | undefined>
  className?: string
}) {
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  async function download() {
    if (isBusy) {
      return
    }

    setIsBusy(true)
    setMessage(undefined)

    const stopped = await before?.()

    if (stopped !== undefined) {
      setMessage(stopped)
      setIsBusy(false)

      return
    }

    try {
      const response = await fetch(href)
      const type = response.headers.get("content-type")

      // Signed out meanwhile, it answers with the page Sign in.
      if (!response.ok || type !== "application/pdf") {
        throw new Error(`No PDF: ${response.status}`)
      }

      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement("a")

      link.href = url
      link.download = decodeURIComponent(
        nameIn(response.headers.get("content-disposition")) ?? "Thesis.pdf"
      )
      link.click()
      // Once the browser has taken it.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (error) {
      console.error(error)
      setMessage(FAILED)
    }

    setIsBusy(false)
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        size="lg"
        aria-disabled={isBusy}
        className={cn(
          "self-start aria-disabled:cursor-wait aria-disabled:opacity-50 @2xl:self-end",
          className
        )}
        onClick={() => void download()}
      >
        <DownloadSimpleIcon aria-hidden />
        <span aria-live="polite">{isBusy ? "Making the PDF…" : label}</span>
      </Button>
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </div>
  )
}
