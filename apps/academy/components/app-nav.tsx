import type { Icon } from "@phosphor-icons/react"
import {
  BooksIcon,
  BuildingsIcon,
  CardsThreeIcon,
  ChatCenteredTextIcon,
  ChatsIcon,
  EnvelopeSimpleIcon,
  FolderSimpleIcon,
  FolderUserIcon,
  MoneyIcon,
  SealCheckIcon,
  SquaresFourIcon,
  TicketIcon,
  UserListIcon,
  UserSwitchIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { CountBadge } from "@imhogen/ui/components/count-badge"
import { NavLink } from "@imhogen/ui/components/nav-link"
import { LookMenuScroll } from "@/components/look/menu-scroll"
import { PAYMENTS_PATH } from "@/lib/finance-payments"
import type { AppLinks, WorkLink } from "@/lib/menu-links"
import type { SupervisorLink } from "@/lib/my-groups"
import type { EnteredWorkspace } from "@/lib/workspaces"

// Each group stands apart from the next.
const group = "nav-section pt-0 pb-0 not-last:pb-4"

function supervisorIcon({
  waiting,
  isTeams,
}: Pick<SupervisorLink, "waiting" | "isTeams">) {
  if (isTeams) {
    return <UserSwitchIcon aria-hidden className="nav-icon" />
  }

  return waiting === undefined ? (
    <BuildingsIcon aria-hidden className="nav-icon" />
  ) : (
    <UserListIcon aria-hidden className="nav-icon" />
  )
}

const workIcons = {
  projects: FolderSimpleIcon,
  reviews: SealCheckIcon,
  invitations: EnvelopeSimpleIcon,
  standards: BooksIcon,
  teams: SquaresFourIcon,
  shared: FolderUserIcon,
  feedback: ChatCenteredTextIcon,
  plan: CardsThreeIcon,
} satisfies Record<WorkLink["key"], Icon>

// What the count after a link is of.
const counted = {
  projects: undefined,
  reviews: { one: "phase to review", many: "phases to review" },
  invitations: { one: "invitation to answer", many: "invitations to answer" },
  standards: undefined,
  teams: undefined,
  shared: undefined,
  feedback: undefined,
  plan: undefined,
} satisfies Record<WorkLink["key"], { one: string; many: string } | undefined>

// Academy's links, the same in the sidebar and in the phone's menu: the open
// workspace, its pages, the phases a supervisor reviews, the invitations that
// wait, the supervisors a contact or IMHOGEN's staff look after, the vouchers of
// finance staff, what IMHOGEN's staff received, and the person's other workspaces.
export function AppNav({
  entered,
  current,
  links: { home, work, supervisors, finance, imhogen, workspaces },
}: {
  // Left out on a page of no workspace.
  entered?: EnteredWorkspace
  // The open page's address, on a page that is not Your projects.
  current?: string
  links: AppLinks
}) {
  return (
    <LookMenuScroll>
      {entered && (
        <div className={group}>
          <Link
            href={home}
            title={entered.workspace.name}
            className="project-card"
          >
            <span className="option-mark">{entered.plan.shortName}</span>
            <span className="project-card-name">{entered.workspace.name}</span>
          </Link>
        </div>
      )}
      {work.length > 0 && (
        <div className={group}>
          <p className="nav-group-title">Work</p>
          {work.map(({ key, href, label, count = 0 }) => {
            const WorkIcon = workIcons[key]
            const words = counted[key]

            return (
              <NavLink
                key={key}
                href={href}
                icon={<WorkIcon aria-hidden className="nav-icon" />}
                active={
                  key === "projects" ? current === undefined : current === href
                }
                badge={words && <CountBadge count={count} {...words} />}
              >
                {label}
              </NavLink>
            )
          })}
        </div>
      )}
      {supervisors.length > 0 && (
        <div className={group}>
          <p className="nav-group-title">Supervisors</p>
          {supervisors.map(({ href, label, title, waiting, isTeams }) => (
            <NavLink
              key={href}
              href={href}
              icon={supervisorIcon({ waiting, isTeams })}
              active={href === current}
              title={title}
              badge={
                <CountBadge
                  count={waiting ?? 0}
                  one="supervisor to confirm or replace"
                  many="supervisors to confirm or replace"
                />
              }
            >
              {label}
            </NavLink>
          ))}
        </div>
      )}
      {finance.length > 0 && (
        <div className={group}>
          <p className="nav-group-title">Finance</p>
          {finance.map(({ href, label }) => (
            <NavLink
              key={href}
              href={href}
              icon={
                href === PAYMENTS_PATH ? (
                  <MoneyIcon aria-hidden className="nav-icon" />
                ) : (
                  <TicketIcon aria-hidden className="nav-icon" />
                )
              }
              active={href === current}
            >
              {label}
            </NavLink>
          ))}
        </div>
      )}
      {imhogen.length > 0 && (
        <div className={group}>
          <p className="nav-group-title">IMHOGEN</p>
          {imhogen.map(({ href, label, count }) => (
            <NavLink
              key={href}
              href={href}
              icon={<ChatsIcon aria-hidden className="nav-icon" />}
              active={href === current}
              badge={
                <CountBadge
                  count={count}
                  one="new piece of feedback"
                  many="new pieces of feedback"
                />
              }
            >
              {label}
            </NavLink>
          ))}
        </div>
      )}
      {workspaces.length > 0 && (
        <div className={group}>
          <p className="nav-group-title">Workspaces</p>
          {workspaces.map(({ id, href, label }) => (
            <NavLink
              key={id}
              href={href}
              icon={<UsersThreeIcon aria-hidden className="nav-icon" />}
              active={id === entered?.workspace.id}
              title={label}
            >
              {label}
            </NavLink>
          ))}
        </div>
      )}
    </LookMenuScroll>
  )
}
