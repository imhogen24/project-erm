import { plans, type Limits, type PlanKey } from "@/db/plans"
import { pathAs } from "@/lib/auth-page"
import {
  closingFees,
  ghsText,
  LEAST_DEPARTMENT_TEAMS,
  shareOf,
} from "@/lib/closing-fee"
import { NO, YES, type Comparison } from "@/lib/comparison"
import { pricesText } from "@/lib/plan-passes"
import { plansOnSale, type PlansOnSale } from "@/lib/plan-prices"
import {
  phaseTitle,
  routes,
  type Route,
  type ServiceTrack,
} from "@/lib/project-routes"

// The public website's words, marks and rows. What comes from the demo's data is in
// website-sample.ts. How to take a mark off is in docs/ACADEMY_STUDIOS/_.md.

export const siteTitle =
  "IMHOGEN Academy: final-year engineering projects, step by step"

export const siteDescription =
  "Run your final-year engineering project from first brief to thesis, with your supervisor's approval at every phase."

export const START_HREF = pathAs("/sign-up", "student")

export const SUPERVISOR_HREF = pathAs("/sign-up", "lecturer")

// What has the mark "Coming soon", because the app cannot do it yet. The stage that
// builds it sets its value to false. A route's mark is `isOpen` in project-routes.ts.
export const comingSoon = {
  // Both follow the one switch in plan-prices.ts.
  capstonePro: !plansOnSale.capstone_pro,
  studioAi: !plansOnSale.studio_ai,
  // Every route has all its screens, from the first phase to the final approval.
  everyPhase: false,
  dataDownload: false,
  screenPdf: false,
  // The report that is put together from the approved chapters.
  thesis: false,
  portfolio: false,
  // Paying the closing fee, and what that unlocks.
  closingPayment: true,
  // What a paid plan will add.
  dataImport: false,
  meetingCalendar: false,
  emailBuilder: false,
  aiHelpers: true,
  aiMinutesSuggestions: true,
  ownStandardsLibrary: false,
  teamOverview: false,
  clientPortal: false,
} satisfies Record<string, boolean>

// The sections the top bar leads to.
export const sectionLinks = [
  { id: "routes", name: "Routes" },
  { id: "plans", name: "Plans" },
  { id: "supervisors", name: "Supervisors" },
] as const

const routeFor: Record<ServiceTrack, string> = {
  "AC-PD": "A machine, device, component or prototype",
  "AC-PR-A": "An existing workshop or factory line",
  "AC-PR-B": "A new processing line or plant",
  "AC-RD": "A question to answer before anything is designed",
}

// Takes the routes as input, so a test can open one.
export function compareRoutes(
  compared: Record<ServiceTrack, Route> = routes
): Comparison<ServiceTrack> {
  const all = Object.values(compared)

  return {
    columns: all.map(({ track, name, mark, isOpen }) => ({
      key: track,
      name,
      shortName: mark,
      isComing: !isOpen,
    })),
    rows: [
      { name: "For", cells: all.map(({ track }) => routeFor[track]) },
      { name: "Phases", cells: all.map(({ phases }) => `${phases.length}`) },
      {
        name: "The phases, in order",
        cells: all.map(({ phases }) => phases.map(phaseTitle)),
      },
      { name: "Leaves out", cells: all.map(({ leavesOut }) => leavesOut) },
    ],
  }
}

const planWords: Record<PlanKey, { isFor: string; price: string }> = {
  academy_free: {
    isFor: "One team, one project",
    price: "Free until the last phase",
  },
  capstone_pro: {
    isFor: "Larger teams and more projects",
    price: pricesText("capstone_pro"),
  },
  studio_ai: {
    isFor: "Departments and organisations",
    price: pricesText("studio_ai"),
  },
}

const NO_LIMIT = "No limit"

const included = (value: boolean) => (value ? YES : NO)

type Compared = {
  name: string
  isComing?: boolean
  cell: (limits: Limits) => string
}

// Every row that follows a plan's limits, and the four that are the same on every plan
// and have no limit in the code.
const planRows: readonly Compared[] = [
  {
    name: "Closing fee, once per project",
    cell: ({ paysClosingFee }) =>
      paysClosingFee
        ? `${ghsText(closingFees.project)}, or ${ghsText(closingFees.researchWithDesign)} for research with a linked design`
        : "Included",
  },
  {
    name: "Active projects",
    cell: ({ activeProjects }) =>
      activeProjects === null ? NO_LIMIT : `${activeProjects}`,
  },
  {
    name: "Students in a team",
    cell: ({ studentsInTeam }) =>
      studentsInTeam === null ? NO_LIMIT : `Up to ${studentsInTeam}`,
  },
  {
    name: "Every phase, with your supervisor's approval",
    isComing: comingSoon.everyPhase,
    cell: () => YES,
  },
  { name: "Supervisor's account", cell: () => "Free" },
  { name: "Standards and methods lookup", cell: () => YES },
  {
    name: "Download your data",
    isComing: comingSoon.dataDownload,
    cell: () => YES,
  },
  {
    name: "PDFs of your screens",
    isComing: comingSoon.screenPdf,
    cell: ({ pdfWithoutWatermark }) =>
      pdfWithoutWatermark ? "Clean" : "With a watermark",
  },
  {
    name: "Several supervisors",
    cell: ({ severalSupervisors }) => included(severalSupervisors),
  },
  {
    name: "Import data",
    isComing: comingSoon.dataImport,
    cell: ({ dataImport }) => included(dataImport),
  },
  {
    name: "Completeness check",
    cell: ({ completenessCheck }) => included(completenessCheck),
  },
  {
    name: "Meeting calendar",
    isComing: comingSoon.meetingCalendar,
    cell: ({ meetingCalendar }) => included(meetingCalendar),
  },
  {
    name: "Email builder",
    isComing: comingSoon.emailBuilder,
    cell: ({ emailBuilder }) => included(emailBuilder),
  },
  {
    name: "AI helpers",
    isComing: comingSoon.aiHelpers,
    cell: ({ aiHelpers }) => included(aiHelpers),
  },
  {
    name: "AI suggestions from minutes",
    isComing: comingSoon.aiMinutesSuggestions,
    cell: ({ aiMinutesSuggestions }) => included(aiMinutesSuggestions),
  },
  {
    name: "Own standards library",
    isComing: comingSoon.ownStandardsLibrary,
    cell: ({ ownStandardsLibrary }) => included(ownStandardsLibrary),
  },
  {
    name: "Team overview",
    isComing: comingSoon.teamOverview,
    cell: ({ teamOverview }) => included(teamOverview),
  },
  {
    name: "Client portal",
    isComing: comingSoon.clientPortal,
    cell: ({ clientPortal }) => included(clientPortal),
  },
]

type ComparedPlan = {
  key: PlanKey
  name: string
  shortName: string
  limits: Limits
}

// The paid plans that have no mark. Which are on sale is said in plan-prices.ts alone.
export const plansWithoutMark: PlansOnSale = {
  capstone_pro: !comingSoon.capstonePro,
  studio_ai: !comingSoon.studioAi,
}

// Takes the plans as input, so a test can change a limit, and which of them have no mark:
// the public website and the page Plan of a workspace each say so.
export function comparePlans(
  compared: Record<PlanKey, ComparedPlan> = plans,
  withoutMark: PlansOnSale = plansWithoutMark
): Comparison<PlanKey> {
  const all = Object.values(compared)

  return {
    columns: all.map(({ key, name, shortName }) => ({
      key,
      name,
      shortName,
      isComing: key !== "academy_free" && !withoutMark[key],
    })),
    rows: [
      { name: "For", cells: all.map(({ key }) => planWords[key].isFor) },
      { name: "Price", cells: all.map(({ key }) => planWords[key].price) },
      ...planRows.map(({ name, isComing, cell }) => ({
        name,
        isComing,
        cells: all.map(({ limits }) => cell(limits)),
      })),
    ],
  }
}

export const closingFeeRows = [
  { isFor: "One project", fee: closingFees.project },
  {
    isFor: "Research with a linked design",
    fee: closingFees.researchWithDesign,
  },
  {
    isFor: `A department that pays for at least ${LEAST_DEPARTMENT_TEAMS} teams, each team`,
    fee: closingFees.departmentTeam,
  },
].map(({ isFor, fee }) => ({
  isFor,
  fee: ghsText(fee),
  each: ghsText(shareOf(fee)),
}))

export const closingFeeLines = [
  "It unlocks the final approval, the clean thesis and the portfolio page.",
  "Teams can split it. Pay with Mobile Money, a card or a department voucher.",
].map((text) => ({ text, isComing: comingSoon.closingPayment }))

export const handInTiles = [
  {
    name: "Thesis",
    text: "One report, put together from your approved work",
    isComing: comingSoon.thesis,
  },
  {
    name: "Portfolio",
    text: "A page to share with employers, once your team agrees",
    isComing: comingSoon.portfolio,
  },
]
