import { SignOutIcon } from "@phosphor-icons/react/ssr"
import Image from "next/image"
import Link from "next/link"
import { Fragment, type ReactNode } from "react"

import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { ThemeButton } from "@imhogen/ui/components/theme-button"
import { cn } from "@imhogen/ui/lib/utils"

// The frame of an app's slim top bar, for screens too narrow for the sidebar:
// the logo, the app's links, then close together the bell, the light or dark
// look and Sign out (or a custom trailing control). It fits at 375px, where the
// logo and the gaps are smaller.
export function MobileBarFrame({
  logoAlt,
  bell,
  end,
  className,
  children,
}: {
  logoAlt: string
  // The app's notification bell, before the light or dark look.
  bell?: ReactNode
  // Replaces the light or dark look and Sign out at the end of the bar, such
  // as on a public demo page.
  end?: ReactNode
  className?: string
  // The app's links.
  children?: ReactNode
}) {
  return (
    <header
      className={cn(
        "flex h-14 items-center justify-between border-b border-foreground/70 bg-background px-3 sm:px-4",
        className
      )}
    >
      <Link
        href="/"
        prefetch={end === undefined ? undefined : false}
        className="outline-none focus-visible:bg-primary/10"
      >
        <Image
          src="/logo.png"
          alt={logoAlt}
          width={112}
          height={27}
          priority
          className="h-auto w-20 sm:w-24"
        />
      </Link>
      <div className="flex items-center gap-1 sm:gap-4">
        {/* Each streams in on its own. As a direct child of the div, one that is
            late as the page hydrates makes React look for the div a second time
            and draw the whole page again (error 418). A fragment with a key
            takes the wait instead; the server drops one without. */}
        <Fragment key="links">{children}</Fragment>
        <div className="flex shrink-0 items-center gap-1">
          <Fragment key="bell">{bell}</Fragment>
          {end !== undefined ? (
            <Fragment key="end">{end}</Fragment>
          ) : (
            <>
              <ThemeButton />
              <SignOutButton
                icon={<SignOutIcon aria-hidden className="size-5" />}
              />
            </>
          )}
        </div>
      </div>
    </header>
  )
}
