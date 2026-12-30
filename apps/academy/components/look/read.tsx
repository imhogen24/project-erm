import { Suspense, type ReactNode } from "react"

import { Arrived } from "@/components/look/arrived"

// The part of a page that takes longer to read, with its shape in its place until it is
// there. Read again, the page keeps what it shows until the new has come.
export const LookRead = ({
  waiting,
  children,
}: {
  waiting: ReactNode
  children: ReactNode
}) => (
  <>
    <Suspense fallback={waiting}>{children}</Suspense>
    <Arrived />
  </>
)
