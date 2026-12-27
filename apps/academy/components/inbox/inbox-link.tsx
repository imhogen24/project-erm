import { TrayIcon } from "@phosphor-icons/react/ssr"

import { CountBadge } from "@imhogen/ui/components/count-badge"
import { NavLink } from "@imhogen/ui/components/nav-link"
import { INBOX_PATH } from "@/lib/project-paths"

// The link in the foot of every menu, with the number of things that wait.
export function InboxLink({
  count,
  current,
}: {
  count: number
  current: string | undefined
}) {
  return (
    <NavLink
      href={INBOX_PATH}
      icon={<TrayIcon aria-hidden className="nav-icon" />}
      active={current === INBOX_PATH}
      badge={
        <CountBadge
          count={count}
          one="thing waiting for you"
          many="things waiting for you"
        />
      }
    >
      Inbox
    </NavLink>
  )
}
