import Image from "next/image"
import type { ReactNode } from "react"

import { LookButton } from "@/components/look/look-button"
import { LookLink } from "@/components/look/look-link"
import { NavMenu } from "@/components/nav-menu"
import { SiteLink } from "@/components/website/site-link"
import { authPage } from "@/lib/auth-page"
import { siteLinks, START_HREF } from "@/lib/website"

const MENU_LINK =
  "flex min-h-12 items-center border-b px-4 text-sm font-medium outline-none last:border-b-0 hover:bg-[var(--surface-tile)] focus-visible:bg-[var(--surface-tile-hover)]"

// The same links on a wide screen and in the phone's Menu.
function BarLinks({
  current,
  className,
}: {
  current: string
  className: string
}): ReactNode {
  return (
    <>
      {siteLinks.map(({ name, href }) => (
        <SiteLink
          key={name}
          href={href}
          current={current}
          className={className}
        >
          {name}
        </SiteLink>
      ))}
      <LookLink href="/sign-in" className={className}>
        Sign in
      </LookLink>
    </>
  )
}

// The top bar of both public pages. It stays in view, and the page blurs behind it. Its
// button is quiet, so the orange one of the page stands alone.
export function WebsiteBar({ current }: { current: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-(--look-line) bg-background/85 backdrop-blur-xl">
      <div className="look-width">
        <div className="look-text flex h-(--look-bar) items-center justify-between gap-4">
          <LookLink href="/" className="look-focus rounded-sm">
            <Image
              src="/logo.png"
              alt={authPage.name}
              width={112}
              height={27}
              priority
              className="h-auto w-24 lg:w-28"
            />
          </LookLink>
          <nav
            aria-label="Main"
            className="hidden items-center gap-6 lg:flex xl:gap-7"
          >
            <BarLinks
              current={current}
              className="look-link look-small look-focus"
            />
            <LookButton asChild size="small">
              <LookLink href={START_HREF}>Start a design project</LookLink>
            </LookButton>
          </nav>
          <div className="flex items-center gap-2 lg:hidden">
            <LookButton asChild size="small">
              <LookLink href={START_HREF}>Start</LookLink>
            </LookButton>
            <NavMenu>
              <BarLinks current={current} className={MENU_LINK} />
            </NavMenu>
          </div>
        </div>
      </div>
    </header>
  )
}
