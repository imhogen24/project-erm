import Link from "next/link"
import type { ReactNode } from "react"

import { CountBadge } from "@imhogen/ui/components/count-badge"
import { LookMore } from "@/components/look/more"
import { RingSign } from "@/components/look/state"
import type { MenuGroup, Waiting } from "@/lib/menu-places"
import type { Ring } from "@/lib/states"

export type Tab = {
  href: string
  label: string
  // More than the name says, on hover.
  title?: string
  // How many things are behind it.
  count?: number
  // The same where they wait for this person, as a small light.
  waiting?: Waiting
  // Where a step of a longer job stands.
  ring?: Ring
}

// A place that is no page, such as a panel over the page: its button.
type TabButton = { key: string; button: ReactNode }

// The places of one thing beside each other, each a page of its own: the one that is open is
// filled, the others step back. They scroll in their own line where they do not fit. The bar
// of LookShell for them is `tabs`.
export function LookTabs({
  label,
  tabs,
  more = [],
  current,
  end,
}: {
  label: string
  tabs: readonly (Tab | TabButton)[]
  // What stands behind More, the last tab. Without any there is no More.
  more?: readonly MenuGroup[]
  // The address of the open one. None of them may be.
  current?: string
  // What can be done here, at the right on the same line.
  end?: ReactNode
}) {
  return (
    <div className="look-tabs">
      <nav aria-label={label} className="look-tabs-places">
        {tabs.map((tab) => {
          if ("button" in tab) {
            return <span key={tab.key}>{tab.button}</span>
          }

          const { href, label, title, count, waiting, ring } = tab

          return (
            <Link
              key={href}
              href={href}
              title={title}
              aria-current={href === current ? "page" : undefined}
              className="look-tab"
            >
              {ring && <RingSign ring={ring} />}
              <span className="truncate">{label}</span>
              {count !== undefined && (
                <span className="look-number">{count}</span>
              )}
              {waiting && <CountBadge {...waiting} />}
            </Link>
          )
        })}
        {more.some(({ places }) => places.length > 0) && (
          <LookMore groups={more} current={current} />
        )}
      </nav>
      {end && <div className="look-tabs-end">{end}</div>}
    </div>
  )
}
