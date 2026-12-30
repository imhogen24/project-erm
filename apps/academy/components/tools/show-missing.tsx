"use client"

import { useEffect } from "react"

import type { FieldError } from "@imhogen/engine/records/validate"
import { showFirstWrong } from "@imhogen/ui/lib/first-wrong"

// On a screen that was opened for a missing answer: brings it into view, with the focus on
// it, once. The sheet above marks it (`missing` of RecordForm), and may mark others too.
export function ShowMissing({ field, row, column }: FieldError) {
  useEffect(() => {
    showFirstWrong(document.querySelector("main"), { field, row, column })
  }, [field, row, column])

  return null
}
