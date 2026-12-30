import Link from "next/link"
import type { ReactNode } from "react"

import type { Ring } from "@/lib/states"
import { RingSign } from "@/components/look/state"

export type Tab = {
  href: string
  label: string
  // How many things are behind it.
  count?: number
  // Where a step of a longer job stands.
  ring?: Ring
}

// The places of one thing beside each other, each a page of its own: the one that is open is
// filled, the others step back. They scroll in their own line where they do not fit. The bar
// of LookShell for them is `tabs`.
export function LookTabs({
  label,
  tabs,
  current,
  end,
}: {
  label: string
  tabs: readonly Tab[]
  // The address of the open one.
  current: string
  // What can be done here, at the right on the same line.
  end?: ReactNode
}) {
  return (
    <div className="look-tabs">
      <nav aria-label={label} className="look-tabs-places">
        {tabs.map(({ href, label, count, ring }) => (
          <Link
            key={href}
            href={href}
            aria-current={href === current ? "page" : undefined}
            className="look-tab"
          >
            {ring && <RingSign ring={ring} />}
            {label}
            {count !== undefined && (
              <span className="look-number">{count}</span>
            )}
          </Link>
        ))}
      </nav>
      {end && <div className="look-tabs-end">{end}</div>}
    </div>
  )
}
