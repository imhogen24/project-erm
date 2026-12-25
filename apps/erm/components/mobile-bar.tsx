import Link from "next/link"

import { CountBadge } from "@imhogen/ui/components/count-badge"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { MobileBarFrame } from "@imhogen/ui/components/mobile-bar-frame"
import { WorkMenu, type WorkPage } from "@/components/work-menu"
import {
  seesArchive,
  seesDelivery,
  seesFabrication,
  seesQuality,
  seesSupport,
} from "@/lib/roles"
import { requireSession } from "@/lib/session"
import { projectsWaitingForTeam } from "@/lib/team"

// How many projects wait for a team, after the Team link. Only rendered for an
// IT/Admin, the only person who may ask. From RDP-127.
async function TeamWaiting() {
  const session = await requireSession()
  const waiting = await projectsWaitingForTeam(session.user.id)

  return (
    <CountBadge
      count={waiting.length}
      one="project needs a team"
      many="projects need a team"
    />
  )
}

// The company pages the person's company roles open (D8 Fabrication, D9
// Quality, D10 Archive, D11 Delivery), in one Work menu; none, no menu.
async function CompanyPages() {
  const session = await requireSession()

  const [fabrication, quality, archive, delivery, support] = await Promise.all([
    seesFabrication(session.user.id),
    seesQuality(session.user.id),
    seesArchive(session.user.id),
    seesDelivery(session.user.id),
    seesSupport(session.user.id),
  ])

  const pages = [
    fabrication && { href: "/fabrication", label: "Fabrication" },
    quality && { href: "/quality", label: "Quality" },
    archive && { href: "/archive", label: "Archive" },
    delivery && { href: "/delivery", label: "Delivery" },
    support && { href: "/support", label: "Support" },
  ].filter((page): page is WorkPage => Boolean(page))

  return pages.length === 0 ? null : <WorkMenu pages={pages} />
}

// The ERM's links in the shared top bar, for screens too narrow for the
// sidebar.
export function MobileBar({
  className,
  canInvite = false,
}: {
  className?: string
  canInvite?: boolean
}) {
  return (
    <MobileBarFrame
      logoAlt="IMHOGEN ERM"
      bell={<NotificationBell variant="sheet" />}
      className={className}
    >
      <CompanyPages />
      {canInvite && (
        <>
          <Link
            href="/admin/invites"
            className="text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:bg-primary/10"
          >
            Invite people
          </Link>
          <Link
            href="/admin/team"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:bg-primary/10"
          >
            Team
            <TeamWaiting />
          </Link>
        </>
      )}
    </MobileBarFrame>
  )
}
