"use client"

import { useState } from "react"

import { DesignSection, Spec } from "@/components/design/spec"
import { LookKeptMenu } from "@/components/look/kept-menu"
import { LookOpenStrip } from "@/components/look/open-strip"
import { LookPin } from "@/components/look/pin"
import {
  afterClosing,
  MOST_PINS,
  pageId,
  PINS_FULL,
  type KeptPage,
} from "@/lib/kept-pages"
import type { DemoKept, DemoPage } from "@/lib/demo-kept"

const here = (id: string) => `#${id}`

const toKept = ({ ring, ...page }: DemoPage): KeptPage => ({
  kind: "page",
  href: here("kept"),
  ...page,
  ...(ring && { ring }),
})

// A strip that can be used: an entry opens when it is pressed, and closes.
function Strip({ pages, starts = 0 }: { pages: KeptPage[]; starts?: number }) {
  const [open, setOpen] = useState(pages)
  const [current, setCurrent] = useState<KeptPage | undefined>(pages[starts])

  return (
    <LookOpenStrip
      pages={open}
      current={current && pageId(current)}
      onOpen={(event, page) => {
        event.preventDefault()
        setCurrent(page)
      }}
      onClose={(page) => {
        const { left, next } = afterClosing(open, page)

        setOpen(left)

        if (current && pageId(page) === pageId(current)) {
          setCurrent(next)
        }
      }}
      className="look-design-strip"
    />
  )
}

function Pinned({ pages }: { pages: KeptPage[] }) {
  const [pins, setPins] = useState(pages)

  return pins.length === 0 ? (
    <p className="look-beside">
      Nothing is pinned, and the group is not there.
    </p>
  ) : (
    <LookKeptMenu
      pins={pins}
      onUnpin={(page) => setPins(afterClosing(pins, page).left)}
      pages={[]}
      onClose={() => undefined}
    />
  )
}

function Pin() {
  const [isPinned, setPinned] = useState(false)

  return <LookPin isPinned={isPinned} onPress={() => setPinned((is) => !is)} />
}

// The strip of open screens, the button Pin and the two groups of the menu, in every state.
export function KeptPart({ screens, minutes, pins }: DemoKept) {
  const open = screens.map(toKept)
  const pinned = pins.map(toKept)

  return (
    <DesignSection part="kept">
      <Spec
        name="Open screens"
        job="The page goes on into the entry of the open one. One alone has no strip."
      >
        <div className="look-design-strips">
          <Strip pages={open.slice(0, 2)} />
          <Strip pages={[...open.slice(0, 3), toKept(minutes)]} starts={1} />
          <Strip pages={open.slice(0, 8)} starts={5} />
          <p className="look-beside look-design-strips-phone">
            On a phone they are in the menu, in the group Open.
          </p>
        </div>
      </Spec>
      <Spec
        name="Pin"
        job="Beside the name of a page. Off once ten are pinned."
      >
        <div className="look-design-pins">
          <span className="look-line">
            <Pin />
          </span>
          <span className="look-line">
            <LookPin isPinned onPress={() => undefined} />
          </span>
          <span className="look-line">
            <LookPin
              isPinned={false}
              reason={PINS_FULL}
              onPress={() => undefined}
            />
          </span>
        </div>
      </Spec>
      <Spec name="In the menu" job="First under Search.">
        <div className="look-design-menus">
          <Pinned pages={[]} />
          <Pinned pages={pinned.slice(0, 3)} />
          <Pinned pages={pinned.slice(0, MOST_PINS)} />
          <LookKeptMenu
            pins={[]}
            onUnpin={() => undefined}
            pages={open.slice(0, 3)}
            current={pageId(open[1]!)}
            onOpen={(event) => event.preventDefault()}
            onClose={() => undefined}
          />
        </div>
      </Spec>
    </DesignSection>
  )
}
