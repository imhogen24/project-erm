import Link from "next/link"
import type { ReactNode } from "react"

// One link of the sidebar: its icon, its name and, after it, a count.
export function NavLink({
  href,
  icon,
  active,
  badge,
  title,
  children,
}: {
  href: string
  icon: ReactNode
  active: boolean
  // A count after the name, such as the projects waiting for a team.
  badge?: ReactNode
  // The whole name on hover, for one that may be cut off.
  title?: string
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={title}
      className="nav-link"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {badge}
    </Link>
  )
}
