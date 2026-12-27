import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { NavMenu } from "@/components/nav-menu"
import { authPage } from "@/lib/auth-page"
import { DEMO_PATH } from "@/lib/project-paths"
import { sectionLinks, START_HREF } from "@/lib/website"

const BAR_LINK =
  "rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium outline-none underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"

const MENU_LINK =
  "flex min-h-12 items-center border-b px-4 text-sm font-medium outline-none last:border-b-0 hover:bg-[var(--surface-tile)] focus-visible:bg-[var(--surface-tile-hover)]"

// The same links on a wide screen and in the phone's Menu.
function BarLinks({ className }: { className: string }): ReactNode {
  return (
    <>
      {sectionLinks.map(({ id, name }) => (
        <a key={id} href={`#${id}`} className={className}>
          {name}
        </a>
      ))}
      <Link href={DEMO_PATH} className={className}>
        Sample project
      </Link>
      <Link href="/sign-in" className={className}>
        Sign in
      </Link>
    </>
  )
}

// The top bar of the public website. It stays in view while the page scrolls.
export function WebsiteBar() {
  return (
    <header className="sticky top-0 z-30 border-b border-foreground/70 bg-background">
      <div className="website-width flex h-14 items-center justify-between gap-4 px-4 lg:h-16 lg:px-0">
        {/* Never fetched ahead: signed in, the same address leads elsewhere. */}
        <Link
          href="/"
          prefetch={false}
          className="outline-none focus-visible:bg-primary/10"
        >
          <Image
            src="/logo.png"
            alt={authPage.name}
            width={128}
            height={31}
            priority
            className="h-auto w-24 lg:w-32"
          />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <BarLinks className={BAR_LINK} />
          <Button asChild className="ml-3">
            <Link href={START_HREF}>Start a design project</Link>
          </Button>
        </nav>
        <div className="flex items-center gap-4 lg:hidden">
          <NavMenu>
            <BarLinks className={MENU_LINK} />
          </NavMenu>
          <Button asChild size="sm">
            <Link href={START_HREF}>Start</Link>
          </Button>
        </div>
      </div>
    </header>
  )
}
