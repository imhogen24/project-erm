import type { ReactNode } from "react"

import { SiteLink } from "@/components/website/site-link"
import { WebsiteBar } from "@/components/website/website-bar"
import { authPage } from "@/lib/auth-page"
import { siteLinks, START_HREF, SUPERVISOR_HREF } from "@/lib/website"

const footLinks = [
  { title: "Academy", links: siteLinks },
  {
    title: "Your account",
    links: [
      { name: "Sign in", href: "/sign-in" },
      { name: "Start a design project", href: START_HREF },
      { name: "Join as a supervisor", href: SUPERVISOR_HREF },
    ],
  },
]

function WebsiteFoot({ current }: { current: string }) {
  return (
    <footer className="border-t border-(--look-line)">
      <div className="look-width">
        <div className="look-text look-small grid grid-cols-2 gap-x-6 gap-y-10 py-16 md:grid-cols-4 lg:grid-cols-6">
          <p className="look-name col-span-2 lg:col-span-4">{authPage.name}</p>
          {footLinks.map(({ title, links }) => (
            <nav key={title} aria-label={title}>
              <p className="look-name pb-3">{title}</p>
              <ul className="flex flex-col">
                {links.map(({ name, href }) => (
                  <li key={name} className="py-1.5">
                    <SiteLink
                      href={href}
                      current={current}
                      className="look-link look-focus"
                    >
                      {name}
                    </SiteLink>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
    </footer>
  )
}

// What both public pages share: the look, the top bar and the footer.
export function WebsitePage({
  current,
  children,
}: {
  // The address of the page, for the links that lead to it and to its sections.
  current: string
  children: ReactNode
}) {
  return (
    <div className="look">
      <WebsiteBar current={current} />
      <main>{children}</main>
      <WebsiteFoot current={current} />
    </div>
  )
}
