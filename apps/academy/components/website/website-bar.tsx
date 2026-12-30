import Image from "next/image"
import type { ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { LookLink } from "@/components/look/look-link"
import { NavMenu } from "@/components/nav-menu"
import { authPage } from "@/lib/auth-page"
import { siteLinks, START_HREF } from "@/lib/website"

const MENU_LINK =
  "flex min-h-12 items-center border-b px-4 text-sm font-medium outline-none last:border-b-0 hover:bg-[var(--surface-tile)] focus-visible:bg-[var(--surface-tile-hover)]"

// The same links on a wide screen and in the phone's Menu.
function BarLinks({
  current,
  className,
}: {
  current?: string
  className: string
}): ReactNode {
  return (
    <>
      {siteLinks.map(({ name, says, href }) => (
        <LookLink
          key={name}
          href={href}
          aria-label={says}
          aria-current={href === current ? "page" : undefined}
          className={className}
        >
          {name}
        </LookLink>
      ))}
      <LookLink href="/sign-in" className={className}>
        Sign in
      </LookLink>
    </>
  )
}

// The top bar of both public pages. It stays in view, and the page blurs behind it. Its
// button is the page's main one, always at hand.
export function WebsiteBar({ current }: { current?: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-(--look-line) bg-background/85 backdrop-blur-xl">
      <div className="look-width">
        <div className="look-text @container flex h-(--look-bar) items-center justify-between gap-4">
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
            <Button asChild>
              <LookLink href={START_HREF}>Start Project</LookLink>
            </Button>
          </nav>
          <div className="flex items-center gap-[min(0.5rem,2vw)] lg:hidden">
            <Button asChild>
              <LookLink href={START_HREF} aria-label="Start Project">
                {/* The second word from 360px on, where both fit beside the logo. */}
                <span>
                  Start
                  <span className="hidden @min-[19.5rem]:inline"> Project</span>
                </span>
              </LookLink>
            </Button>
            <NavMenu>
              <nav aria-label="Main" className="flex flex-col">
                <BarLinks current={current} className={MENU_LINK} />
              </nav>
            </NavMenu>
          </div>
        </div>
      </div>
    </header>
  )
}
