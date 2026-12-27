import Image from "next/image"
import Link from "next/link"
import { Fragment, type ReactNode } from "react"

import { Sheet } from "@imhogen/ui/components/sheet"
import { SidebarToggle } from "@imhogen/ui/components/sidebar-toggle"
import { UserMenu } from "@imhogen/ui/components/user-menu"

type SidebarFoot =
  | {
      // Replaces the person signed in at the foot, such as on a public demo page.
      footer: ReactNode
      name?: undefined
      detail?: undefined
    }
  | {
      footer?: undefined
      // Who is signed in, and the line under their name.
      name: string
      detail?: string
    }

// The frame of an app's sidebar: the logo with the bell and the close button,
// the app's links, and the person signed in (or a custom foot) at the bottom.
// It floats over the drafting table on wide screens, with its edges on the
// grid: one square in, three squares wide. On narrower screens the top bar
// (`MobileBarFrame`) is shown instead.
export function SidebarFrame(
  props: {
    logoAlt: string
    // The app's notification bell, beside the close button.
    bell?: ReactNode
    // The app's links.
    children: ReactNode
  } & SidebarFoot
) {
  const { logoAlt, bell, children } = props

  return (
    <>
      {/* Left in the sidebar's place while it is closed. */}
      <SidebarToggle action="open" />
      <Sheet className="sidebar-frame z-20 hidden flex-col shadow-xl shadow-foreground/10 xl:flex">
        <aside aria-label="Sidebar" className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b pr-3 pl-5">
            <Link
              href="/"
              prefetch={props.footer === undefined ? undefined : false}
              className="outline-none focus-visible:bg-primary/10"
            >
              <Image
                src="/logo.png"
                alt={logoAlt}
                width={112}
                height={27}
                priority
                className="h-auto w-28"
              />
            </Link>
            <div className="flex items-center">
              {/* In a fragment with a key, as in MobileBarFrame. */}
              <Fragment key="bell">{bell}</Fragment>
              <SidebarToggle action="close" />
            </div>
          </div>
          <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
            <Fragment key="links">{children}</Fragment>
          </nav>
          {props.footer !== undefined ? (
            <Fragment key="footer">{props.footer}</Fragment>
          ) : props.name !== undefined ? (
            <UserMenu name={props.name} detail={props.detail} />
          ) : null}
        </aside>
      </Sheet>
    </>
  )
}
