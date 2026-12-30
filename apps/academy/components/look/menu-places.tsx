import type { Icon } from "@phosphor-icons/react"
import {
  BooksIcon,
  BriefcaseIcon,
  BuildingsIcon,
  CalendarBlankIcon,
  CardsThreeIcon,
  ClipboardTextIcon,
  EnvelopeSimpleIcon,
  FolderSimpleIcon,
  FolderUserIcon,
  GaugeIcon,
  LinkSimpleIcon,
  ListChecksIcon,
  MoneyIcon,
  ReceiptIcon,
  SealCheckIcon,
  SquaresFourIcon,
  TicketIcon,
  UserListIcon,
  UserSwitchIcon,
  UsersThreeIcon,
  VideoCameraIcon,
} from "@phosphor-icons/react/ssr"

import { CountBadge } from "@imhogen/ui/components/count-badge"
import { NavLink } from "@imhogen/ui/components/nav-link"
import { MinutesButton } from "@/components/minutes/minutes-button"
import {
  isPage,
  type MenuGroup,
  type MenuPlace,
  type MenuPlaces,
} from "@/lib/menu-places"

const icons = {
  overview: SquaresFourIcon,
  work: ListChecksIcon,
  form: ClipboardTextIcon,
  team: UsersThreeIcon,
  calendar: CalendarBlankIcon,
  meetings: VideoCameraIcon,
  emails: EnvelopeSimpleIcon,
  limits: GaugeIcon,
  linked: LinkSimpleIcon,
  "closing-fee": ReceiptIcon,
  portfolio: BriefcaseIcon,
  projects: FolderSimpleIcon,
  reviews: SealCheckIcon,
  invitations: EnvelopeSimpleIcon,
  standards: BooksIcon,
  teams: SquaresFourIcon,
  shared: FolderUserIcon,
  plan: CardsThreeIcon,
  "waiting-list": UserListIcon,
  "supervisor-teams": UserSwitchIcon,
  group: BuildingsIcon,
  vouchers: TicketIcon,
  payments: MoneyIcon,
} satisfies Record<MenuPlace["icon"], Icon>

function PlaceRow({ place, current }: { place: MenuPlace; current?: string }) {
  const PlaceIcon = icons[place.icon]

  return (
    <NavLink
      href={place.href}
      icon={<PlaceIcon aria-hidden className="nav-icon" />}
      active={place.href === current}
      title={place.title}
      badge={place.waiting && <CountBadge {...place.waiting} />}
    >
      {place.label}
    </NavLink>
  )
}

// Places as rows, in their groups: what stands under More.
export const PlaceGroups = ({
  groups,
  current,
}: {
  groups: readonly MenuGroup[]
  current?: string
}) =>
  groups.map(({ name, places }) => (
    <div key={name ?? "first"} className="look-menu-group">
      {name && <p className="nav-group-title">{name}</p>}
      {places.map((place) => (
        <PlaceRow key={place.href} place={place} current={current} />
      ))}
    </div>
  ))

// All of them, for the phone's Menu: first the tabs, then what a wide screen has under More,
// in the same order. A group that goes on from the tabs has no gap before it.
export function AllPlaces({
  places: { shown, more },
  current,
}: {
  places: MenuPlaces
  current?: string
}) {
  const [first, ...rest] = more

  return (
    <>
      <div className="look-menu-group">
        {shown.map((place) =>
          isPage(place) ? (
            <PlaceRow key={place.href} place={place} current={current} />
          ) : (
            <MinutesButton key={place.opens} />
          )
        )}
        {first && !first.name && (
          <>
            {first.places.map((place) => (
              <PlaceRow key={place.href} place={place} current={current} />
            ))}
          </>
        )}
      </div>
      <PlaceGroups
        groups={first && !first.name ? rest : more}
        current={current}
      />
    </>
  )
}
