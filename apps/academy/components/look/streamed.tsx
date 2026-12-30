"use client"

import {
  Suspense,
  use,
  useEffect,
  useState,
  useTransition,
  type ReactNode,
} from "react"

const Read = ({ content }: { content: Promise<ReactNode> }) => use(content)

// Milliseconds between two tries.
const AGAIN = 40

// The part of a page that is read after the rest is sent, with its shape until it is there.
// The page calls the component that reads it and passes on what it returns, unawaited:
// `content={PhasePage({ entered, workbook })}`.
//
// The shape is for the first time only. When a save sends the page again, what is on the
// screen stays, with the focus and what was typed, until the new part takes its place.
// React 19.2 with Next.js 16.1 at times forgets such a change that had to wait inside a
// `Suspense`, and the page goes on saying what was true before the save. Any other update
// makes it look again, so one is made until the change is there. e2e/phase-tasks.spec.ts
// saves many times in a row to hold this.
export function LookStreamed({
  skeleton,
  content,
}: {
  skeleton: ReactNode
  content: Promise<ReactNode>
}) {
  const [shown, setShown] = useState(content)
  const [isChanging, startTransition] = useTransition()
  const [, lookAgain] = useState(0)

  useEffect(() => {
    let isOld = false

    const show = () => {
      if (!isOld) {
        startTransition(() => setShown(content))
      }
    }

    // Also when it failed, so that the page says so.
    content.then(show, show)

    return () => {
      isOld = true
    }
  }, [content])

  useEffect(() => {
    if (!isChanging) {
      return
    }

    const timer = setInterval(() => lookAgain((times) => times + 1), AGAIN)

    return () => clearInterval(timer)
  }, [isChanging])

  return (
    <Suspense fallback={skeleton}>
      <Read content={shown} />
    </Suspense>
  )
}
