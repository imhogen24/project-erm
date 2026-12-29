import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import { LookLink } from "@/components/look/look-link"
import { WebsiteBar } from "@/components/website/website-bar"
import { authPage } from "@/lib/auth-page"
import { siteLinks, START_HREF, SUPERVISOR_HREF } from "@/lib/website"
import { websiteTheme } from "@/lib/website-theme"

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

function WebsiteFoot() {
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
                    <LookLink href={href} className="look-link look-focus">
                      {name}
                    </LookLink>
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

// What both public pages share: the look, the top bar and the footer. The class of the look
// is here too, for a visitor without JavaScript: only a script can put it on <html>.
export function WebsitePage({
  current,
  children,
}: {
  // The address of the page, for the link that leads to it.
  current?: string
  children: ReactNode
}) {
  return (
    <div className={cn("look", websiteTheme)}>
      <WebsiteBar current={current} />
      <main>{children}</main>
      <WebsiteFoot />
    </div>
  )
}
