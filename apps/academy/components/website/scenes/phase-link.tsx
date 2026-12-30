"use client"

import type { ComponentProps } from "react"

import { LookLink } from "@/components/look/look-link"

// A link to another place of the scene it stands in. The browser goes there, and drops the
// focus on the way, as the place is nothing that can have it. The link takes it back, so
// Tab goes on from the name that was pressed. Without this the link still leads there.
export function PhaseLink(props: ComponentProps<"a">) {
  return (
    <LookLink
      {...props}
      onClick={({ currentTarget }) =>
        setTimeout(() => currentTarget.focus({ preventScroll: true }))
      }
    />
  )
}
