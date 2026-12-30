import { useId } from "react"

import { LookLink } from "@/components/look/look-link"
import { RoundMark } from "@/components/look/round-mark"
import { authPage } from "@/lib/auth-page"
import { footLinks, type Foot, type FootLink } from "@/lib/website-foot"

function FootLinks({
  links,
  label,
  className,
}: {
  links: FootLink[]
  // The ID of the words that name the list.
  label?: string
  className?: string
}) {
  return (
    <ul aria-labelledby={label} className={className}>
      {links.map(({ name, says, href }) => (
        <li key={name}>
          <LookLink
            href={href}
            aria-label={says}
            className="look-foot-link look-link look-focus"
          >
            {name}
          </LookLink>
        </li>
      ))}
    </ul>
  )
}

function FootColumn({ title, links }: { title: string; links: FootLink[] }) {
  const id = useId()

  return (
    <div>
      <p id={id} className="look-foot-title look-name">
        {title}
      </p>
      <FootLinks links={links} label={id} />
    </div>
  )
}

// The end of both public pages: the round mark alone at the left, then the links in
// columns that fill the width, and a quiet row under them once there is a link for it.
export function WebsiteFoot({
  columns = footLinks.columns,
  row = footLinks.row,
}: Partial<Foot>) {
  return (
    <footer className="border-t border-(--look-line)">
      <div className="look-width">
        <div className="look-text look-small look-foot">
          <LookLink
            href="/"
            aria-label={authPage.name}
            className="look-round-link look-focus"
          >
            <RoundMark />
          </LookLink>
          <nav aria-label="Footer" className="look-foot-columns">
            {columns.map((column) => (
              <FootColumn key={column.title} {...column} />
            ))}
            {row.length > 0 && (
              <FootLinks links={row} className="look-foot-row" />
            )}
          </nav>
        </div>
      </div>
    </footer>
  )
}
