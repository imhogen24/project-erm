"use client"

import { CheckIcon, CopyIcon } from "@phosphor-icons/react"
import { useEffect, useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"

// Copies `text` to the clipboard, such as D6.5.1's file name to paste into
// the CAD software, and reads Copied for a moment after. Nothing to copy,
// it is disabled.
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) {
      return
    }

    const timer = setTimeout(() => setCopied(false), 2000)

    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    await navigator.clipboard.writeText(text)
    setCopied(true)
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
      title={copied ? "Copied" : "Copy"}
      disabled={text === ""}
      className="tile-action size-12 shrink-0"
      onClick={copy}
    >
      {copied ? (
        <CheckIcon aria-hidden className="size-5" />
      ) : (
        <CopyIcon aria-hidden className="size-5" />
      )}
    </Button>
  )
}
