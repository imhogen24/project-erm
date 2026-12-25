import { SignOutIcon } from "@phosphor-icons/react/ssr"
import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"

import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { cn } from "@imhogen/ui/lib/utils"

// The frame of an app's slim top bar, for screens too narrow for the sidebar:
// the logo, the app's links, the bell and Sign out.
export function MobileBarFrame({
  logoAlt,
  bell,
  className,
  children,
}: {
  logoAlt: string
  // The app's notification bell, before Sign out.
  bell?: ReactNode
  className?: string
  // The app's links.
  children?: ReactNode
}) {
  return (
    <header
      className={cn(
        "flex h-14 items-center justify-between border-b border-foreground/70 bg-background px-4",
        className
      )}
    >
      <Link href="/" className="outline-none focus-visible:bg-primary/10">
        <Image
          src="/logo.png"
          alt={logoAlt}
          width={112}
          height={27}
          priority
          className="h-auto w-24"
        />
      </Link>
      <div className="flex items-center gap-4">
        {children}
        {bell}
        <SignOutButton icon={<SignOutIcon aria-hidden className="size-5" />} />
      </div>
    </header>
  )
}
