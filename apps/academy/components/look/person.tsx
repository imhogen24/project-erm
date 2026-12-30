"use client"

import { SignOutIcon, UsersThreeIcon } from "@phosphor-icons/react"
import type { ReactNode } from "react"

import { NavLink } from "@imhogen/ui/components/nav-link"
import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { ThemeButton } from "@imhogen/ui/components/theme-button"
import { LookFace } from "@/components/look/face"
import { NavMenu } from "@/components/nav-menu"
import type { WorkspaceLink } from "@/lib/menu-links"

type Person = { name: string; email: string }

// Who is signed in: their face, name and email, then the light or dark look and Sign out.
// Whole names and emails wrap, as nothing else on the screen says them.
export function LookPerson({ name, email }: Person) {
  const at = email.indexOf("@") + 1

  return (
    <div className="look-person">
      <LookFace name={name} size="large" />
      <span className="look-small flex min-w-0 flex-1 flex-col">
        <span className="look-ink-full font-medium wrap-anywhere">{name}</span>
        <span className="wrap-anywhere">
          {/* On to a second line only after the @. */}
          {email.slice(0, at)}
          <wbr />
          {email.slice(at)}
        </span>
      </span>
      <div className="look-tools flex shrink-0 items-center">
        <ThemeButton />
        <SignOutButton icon={<SignOutIcon aria-hidden />} />
      </div>
    </div>
  )
}

// The person's workspaces, for somebody in more than one.
export function WorkspaceLinks({
  workspaces,
  open,
}: {
  workspaces: readonly WorkspaceLink[]
  // The ID of the one whose page is open.
  open?: string
}) {
  if (workspaces.length === 0) {
    return null
  }

  return (
    <nav aria-label="Workspaces" className="look-menu-group">
      <p className="nav-group-title">Workspaces</p>
      {workspaces.map(({ id, href, label }) => (
        <NavLink
          key={id}
          href={href}
          icon={<UsersThreeIcon aria-hidden className="nav-icon" />}
          active={id === open}
          title={label}
        >
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

// The person at the end of the bar, and what stands behind them: their other workspaces, and
// who they are with the look and Sign out. `children` is what the bar has no room for.
export function LookPersonMenu({
  person,
  workspaces,
  openWorkspace,
  children,
}: {
  person: Person
  workspaces: readonly WorkspaceLink[]
  openWorkspace?: string
  children?: ReactNode
}) {
  return (
    <NavMenu
      label="You"
      className="look-menu-you"
      trigger={
        <button
          type="button"
          aria-label={`Signed in as ${person.name}`}
          title={`${person.name}, ${person.email}`}
          data-person-menu
          className="look-person-face"
        >
          <LookFace name={person.name} size="large" />
        </button>
      }
    >
      <LookPerson {...person} />
      {children}
      <div className="look-menu-places">
        <WorkspaceLinks workspaces={workspaces} open={openWorkspace} />
      </div>
    </NavMenu>
  )
}
