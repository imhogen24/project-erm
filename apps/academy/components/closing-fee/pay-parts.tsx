"use client"

import { LookMessage } from "@/components/look/message"
import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

const Refused = createContext<(message: string | undefined) => void>(
  () => undefined
)

// What the buttons that pay tell of a refusal, and of a new try.
export const useRefused = () => use(Refused)

// The parts of a page with buttons that pay. It holds why a payment was refused, and not the
// buttons: when somebody else has just paid, they are gone with the panel around them as
// soon as the page is read again, and the message must outlast them. So it stands at the
// same place of the page, whatever is owed.
export function PayParts({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string>()
  const line = useRef<HTMLDivElement>(null)

  // The button may be far under it on a phone.
  useEffect(() => {
    if (message) {
      line.current?.scrollIntoView({ block: "nearest" })
    }
  }, [message])

  return (
    <div className="look-page">
      {message && (
        <LookMessage ref={line} role="alert" tone="error">
          {message}
        </LookMessage>
      )}
      <Refused value={setMessage}>{children}</Refused>
    </div>
  )
}
