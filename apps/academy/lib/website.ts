import { plans, type Limits, type PlanKey } from "@/db/plans"
import { pathAs } from "@/lib/auth-page"
import {
  closingFees,
  ghsText,
  LEAST_DEPARTMENT_TEAMS,
  shareOf,
} from "@/lib/closing-fee"
import { NO, YES, type Comparison } from "@/lib/comparison"
import { priceLines } from "@/lib/plan-passes"
import { plansOnSale, type PlansOnSale } from "@/lib/plan-prices"
import { DEMO_PATH } from "@/lib/project-paths"
import {
  phaseTitle,
  routes,
  type Route,
  type ServiceTrack,
} from "@/lib/project-routes"
import { PLANS_PATH } from "@/lib/website-theme"

// The public website's words, marks and rows. What comes from the demo's data is in
// website-sample.ts. How to take a mark off is in docs/ACADEMY_STUDIOS/_.md.

export const siteTitle =
  "IMHOGEN Academy: final-year engineering projects, step by step"

export const siteDescription =
  "Run your final-year engineering project from first brief to thesis, with your supervisor's approval at every phase."

export const plansTitle = "Plans and prices · IMHOGEN Academy"

export const plansDescription =
  "Compare Academy Free, Capstone Pro and Studio AI row by row, and see the closing fee a team pays once per project."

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

// `says` is what a screen reader hears, where that is more than the name. It begins with it.
export type SiteLink = { name: string; says?: string; href: string }

// The way to the sample project has one name everywhere. A screen reader hears what is
// explored.
export const exploreLink = {
  name: "Explore",
  says: "Explore the sample project",
  href: DEMO_PATH,
}

// The links of the top bar and the phone's Menu, the same on both pages. One with a `#`
// leads to a section of the landing page. The footer has its own list (website-foot.ts).
export const siteLinks: SiteLink[] = [
  { name: "Routes", href: "/#routes" },
  { name: "Plans", href: PLANS_PATH },
  { name: "Supervisors", href: "/#supervisors" },
  exploreLink,
]

const routeFor: Record<ServiceTrack, string> = {
  "AC-PD": "A machine, device, component or prototype",
  "AC-PR-A": "An existing workshop or factory line",
  "AC-PR-B": "A new processing line or plant",
  "AC-RD": "A question to answer before anything is designed",
}

// The routes as the website shows them. Takes them as input, so a test can open one.
export const routeCells = (shown: Record<ServiceTrack, Route> = routes) =>
  Object.values(shown).map(({ track, name, phases, leavesOut, isOpen }) => ({
    track,
    name,
    isFor: routeFor[track],
    phases: phases.map(phaseTitle),
    leavesOut,
    isComing: !isOpen,
  }))

const planWords: Record<PlanKey, { isFor: string; prices: string[] }> = {
  academy_free: {
    isFor: "One team, one project",
    prices: ["Free until the last phase"],
  },
  capstone_pro: {
    isFor: "Larger teams and more projects",
    prices: priceLines("capstone_pro"),
  },
  studio_ai: {
    isFor: "Departments and organisations",
    prices: priceLines("studio_ai"),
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
      {
        name: "Price",
        cells: all.map(({ key }) => planWords[key].prices.join(", ")),
      },
      ...planRows.map(({ name, isComing, cell }) => ({
        name,
        isComing,
        cells: all.map(({ limits }) => cell(limits)),
      })),
    ],
  }
}

type PlanLine = { text: string; isComing: boolean }

// The lines a plan may show, by what its limits say. One a plan does not have is empty.
const lineOf = {
  projects: ({ activeProjects }) =>
    activeProjects === null
      ? "No limit on projects"
      : `${activeProjects} active ${activeProjects === 1 ? "project" : "projects"}`,
  students: ({ studentsInTeam }) =>
    studentsInTeam === null
      ? "No limit on students"
      : `Up to ${studentsInTeam} students`,
  supervisor: () => "Your supervisor's account is free",
  supervisors: ({ severalSupervisors }) =>
    severalSupervisors ? "Several supervisors" : "",
  pdf: ({ pdfWithoutWatermark }) =>
    pdfWithoutWatermark ? "PDFs without a watermark" : "PDFs with a watermark",
  aiHelpers: ({ aiHelpers }) => (aiHelpers ? "AI helpers" : ""),
  library: ({ ownStandardsLibrary }) =>
    ownStandardsLibrary ? "Own standards library" : "",
  overview: ({ teamOverview }) => (teamOverview ? "Team overview" : ""),
  closingFee: ({ paysClosingFee }) =>
    paysClosingFee
      ? `A closing fee of ${ghsText(closingFees.project)} for one project`
      : "Closing fee included",
} satisfies Record<string, (limits: Limits) => string>

type LineName = keyof typeof lineOf

const isLineComing: Partial<Record<LineName, boolean>> = {
  pdf: comingSoon.screenPdf,
  aiHelpers: comingSoon.aiHelpers,
  library: comingSoon.ownStandardsLibrary,
  overview: comingSoon.teamOverview,
}

// Five at most, the ones that tell the plans apart. The rest is on the page Plans.
const linesShown: Record<PlanKey, readonly LineName[]> = {
  academy_free: ["projects", "students", "supervisor", "pdf", "closingFee"],
  capstone_pro: ["projects", "students", "supervisors", "pdf", "closingFee"],
  studio_ai: ["projects", "aiHelpers", "library", "overview", "closingFee"],
}

// The plans in short. Takes the same as comparePlans, for the same reasons. The mark on
// a plan stands for all its lines, so they have none of their own.
export function planCells(
  shown: Record<PlanKey, ComparedPlan> = plans,
  withoutMark: PlansOnSale = plansWithoutMark
) {
  return Object.values(shown).map(({ key, name, limits }) => {
    const isComing = key !== "academy_free" && !withoutMark[key]

    return {
      key,
      name,
      ...planWords[key],
      isComing,
      lines: linesShown[key].flatMap((line): PlanLine[] => {
        const text = lineOf[line](limits)

        return text === ""
          ? []
          : [{ text, isComing: !isComing && (isLineComing[line] ?? false) }]
      }),
    }
  })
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
    text: "One report, put together from your approved work.",
    isComing: comingSoon.thesis,
  },
  {
    name: "Portfolio",
    text: "A page to share with employers, once your team agrees.",
    isComing: comingSoon.portfolio,
  },
]
