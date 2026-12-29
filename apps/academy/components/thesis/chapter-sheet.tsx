"use client"

import type { ReactNode } from "react"

import { draftScope, useIsDeciding } from "@/components/ai/draft-focus"

// Wraps a chapter's sheet so it can take focus once the last suggestion is gone and
// becomes inert while a suggestion is being decided.
export function ChapterSheet({
  id,
  projectId,
  toolId,
  children,
}: {
  id: string
  projectId: string
  toolId: string
  children: ReactNode
}) {
  const isDeciding = useIsDeciding(draftScope(projectId, toolId))

  return (
    <div
      id={id}
      tabIndex={-1}
      inert={isDeciding || undefined}
      className="outline-none"
    >
      {children}
    </div>
  )
}
