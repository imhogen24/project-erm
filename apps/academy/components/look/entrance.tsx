import Image from "next/image"
import type { ReactNode } from "react"

import { LookLink } from "@/components/look/look-link"
import {
  Machine,
  MachineParts,
  MachineSheet,
  order,
} from "@/components/website/machine/machine"
import type { PartName } from "@/components/website/machine/parts"
import { authPage } from "@/lib/auth-page"

const bench = ["frame", "motor", "deck"] as const

const drums = [...bench, "chute", "grater", "discharge", "peeler"] as const

// How far the machine is built. Somebody who comes in builds it page by page, and whoever
// has an account finds it finished.
const stages = {
  bench,
  drums,
  hopper: [...drums, "hopper"],
  finished: order,
} satisfies Record<string, readonly PartName[]>

export type EntranceStage = keyof typeof stages

// Every page before the app opens. It goes on from the landing page: the logo and the words
// stand on the same edges, and the machine of the opening at the right, built as far as the
// person has come. What is still to come is an outline.
export function LookEntrance({
  title,
  stage,
  isBare = false,
  leadsHome = true,
  footer,
  children,
}: {
  title: string
  stage: EntranceStage
  // Without the outline: there is nothing to come.
  isBare?: boolean
  // Off for somebody who is signed in, whom the start page would only lead back here.
  leadsHome?: boolean
  // Under the form, such as the link to the other of signing in and signing up.
  footer?: ReactNode
  children: ReactNode
}) {
  const built: readonly PartName[] = stages[stage]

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
      <header className="look-entrance-bar">
        <div className="look-width">
          <div className="look-text flex h-(--look-bar) items-center">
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
          </div>
        </div>
      </header>
      <div className="look-width look-entrance-body">
        <main className="look-text look-entrance-main">
          <h1 className="look-page-title">{title}</h1>
          {children}
          {footer && <div className="look-entrance-foot">{footer}</div>}
        </main>
        <div aria-hidden className="look-entrance-scene">
          <MachineParts />
          <MachineSheet
            box={[-92, -152, 200, 264]}
            className="look-entrance-machine"
          >
            <Machine
              only={isBare ? built : order}
              classes={Object.fromEntries(
                order.flatMap((name) =>
                  built.includes(name) ? [] : [[name, "look-entrance-outline"]]
                )
              )}
              moves={stage === "hopper" ? { hopper: [0, -27] } : {}}
            />
            {stage === "hopper" && (
              <path
                className="draw draw-dash draw-light"
                d="M-25.1 -73.5V-46.5M-2.6 -60.5V-33.5M21.6 -74.5V-47.5"
              />
            )}
          </MachineSheet>
        </div>
      </div>
    </div>
  )
}
