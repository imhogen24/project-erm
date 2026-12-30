import Image from "next/image"
import type { ReactNode } from "react"

import { EntrancePicture } from "@/components/look/entrance-picture"
import { LookLink } from "@/components/look/look-link"
import type { PictureName } from "@/components/website/machine/machine-picture"
import { authPage } from "@/lib/auth-page"

// How far the person has come, in the pictures of the landing page: the space of the machine
// with the brief in it, the model in clay, the machine in glass, and the finished one for
// whoever has an account, whose work is waiting.
const pictures = {
  bench: "p1",
  drums: "p2",
  hopper: "p3",
  finished: "opening",
} as const satisfies Record<string, PictureName>

export type EntranceStage = keyof typeof pictures

// Every page before the app opens: the form in the middle of the left half, and at the right
// the real machine in a panel like that of the app. A form taller than the window scrolls
// past the panel. On a phone the panel stands under the form, where there is room for it.
export function LookEntrance({
  title,
  stage,
  leadsHome = true,
  footer,
  children,
}: {
  title: string
  stage: EntranceStage
  // Off for somebody who is signed in, whom the start page would only lead back here.
  leadsHome?: boolean
  // Under the form, such as the link to the other of signing in and signing up.
  footer?: ReactNode
  children: ReactNode
}) {
  const logo = (
    <Image
      src="/logo.png"
      alt={authPage.name}
      width={112}
      height={27}
      priority
      className="h-auto w-24 lg:w-28"
    />
  )

  return (
    <div className="look-entrance">
      <div className="look-entrance-side">
        <header className="look-entrance-bar">
          {leadsHome ? (
            <LookLink
              href="/"
              className="look-focus flex min-h-(--look-control-large) items-center rounded-(--look-corner-small)"
            >
              {logo}
            </LookLink>
          ) : (
            logo
          )}
        </header>
        <main className="look-entrance-main">
          <h1 className="look-page-title">{title}</h1>
          {children}
          {footer && <div className="look-entrance-foot">{footer}</div>}
        </main>
      </div>
      <div aria-hidden className="look-entrance-scene">
        {/* Dark in either look: the machine is lit for it. */}
        <div className="look-entrance-panel dark">
          <EntrancePicture key={pictures[stage]} name={pictures[stage]} />
        </div>
      </div>
    </div>
  )
}
