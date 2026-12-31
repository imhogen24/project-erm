import type { Icon } from "@phosphor-icons/react"
import {
  BooksIcon,
  BriefcaseIcon,
  BuildingsIcon,
  CalendarBlankIcon,
  CardsThreeIcon,
  ChatCenteredTextIcon,
  ChatsIcon,
  ClipboardTextIcon,
  EnvelopeSimpleIcon,
  FolderSimpleIcon,
  FolderUserIcon,
  GaugeIcon,
  GraduationCapIcon,
  LinkSimpleIcon,
  ListChecksIcon,
  MoneyIcon,
  ReceiptIcon,
  SealCheckIcon,
  SquaresFourIcon,
  TicketIcon,
  TrayIcon,
  UserListIcon,
  UserSwitchIcon,
  UsersThreeIcon,
  VideoCameraIcon,
} from "@phosphor-icons/react/ssr"

import type { ProjectLink, WorkLink } from "@/lib/menu-links"

// The icon of every page of the menus, by the key of its link, for the menus themselves and
// for a page that is pinned.

export const workIcons = {
  projects: FolderSimpleIcon,
  reviews: SealCheckIcon,
  invitations: EnvelopeSimpleIcon,
  standards: BooksIcon,
  teams: SquaresFourIcon,
  shared: FolderUserIcon,
  feedback: ChatCenteredTextIcon,
  plan: CardsThreeIcon,
} satisfies Record<WorkLink["key"], Icon>

export const projectIcons = {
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
} satisfies Record<ProjectLink["key"], Icon>

const signs = new Map(
  Object.entries({
    ...workIcons,
    ...projectIcons,
    thesis: GraduationCapIcon,
    inbox: TrayIcon,
    supervisors: UserListIcon,
    "supervisor-teams": UserSwitchIcon,
    groups: BuildingsIcon,
    group: BuildingsIcon,
    vouchers: TicketIcon,
    payments: MoneyIcon,
    "received-feedback": ChatsIcon,
    workspace: UsersThreeIcon,
  }).map(([key, Sign]) => [
    key,
    <Sign key={key} aria-hidden className="nav-icon" />,
  ])
)

// By the key of a pinned page (lib/menu-pages.ts), which names its workspace or its group
// after a colon.
export const menuIconOf = (page: string) => signs.get(page.split(":")[0]!)
