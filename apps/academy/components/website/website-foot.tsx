import { useId } from "react"

import { LookLink } from "@/components/look/look-link"
import { RoundMark } from "@/components/look/round-mark"
import { authPage } from "@/lib/auth-page"
import { footLinks, quotesLink, type FootLink } from "@/lib/website-foot"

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

// The end of every public page: the round mark alone at the left, then the links in
// columns that fill the width, and a quiet row under them.
export function WebsiteFoot({
  hasQuotes,
}: {
  // Whether a quote is published now, which the page asked.
  hasQuotes: boolean
}) {
  const { columns, row } = footLinks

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
            <FootLinks
              links={hasQuotes ? [...row, quotesLink] : row}
              className="look-foot-row"
            />
          </nav>
        </div>
      </div>
    </footer>
  )
}
