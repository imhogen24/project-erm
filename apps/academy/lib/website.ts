import { plans, type Limits, type PlanKey } from "@/db/plans"
import { pathAs } from "@/lib/auth-page"
import {
  closingFees,
  ghsText,
  LEAST_DEPARTMENT_TEAMS,
  shareOf,
} from "@/lib/closing-fee"
import { PESEWAS_IN_A_CEDI, pesewasText } from "@/lib/closing-payment"
import { dividedBetween, splitText } from "@/lib/closing-shares"
import { NO, YES, type Comparison } from "@/lib/comparison"
import { priceLines } from "@/lib/plan-passes"
import { paidPlans, plansOnSale, type PlansOnSale } from "@/lib/plan-prices"
import { DEMO_PATH } from "@/lib/project-paths"
import {
  phaseTitle,
  routes,
  type Route,
  type ServiceTrack,
} from "@/lib/project-routes"
import { PLANS_PATH } from "@/lib/website-theme"

// The public website's words and rows, and the switches that say what is on it. What comes
// from the demo's data is in website-sample.ts. How to make something appear is in
// docs/ACADEMY_STUDIOS/_.md.

export const siteTitle =
  "IMHOGEN Academy: final-year engineering projects, step by step"

export const siteDescription =
  "Run your final-year engineering project from first brief to thesis, with your supervisor's approval at every phase."

export const plansTitle = "Plans and prices · IMHOGEN Academy"

// Search engines show it, so it names a paid plan only once that one is sold.
export function plansDescriptionOf(onSale: PlansOnSale = plansOnSale): string {
  const sold = paidPlans.filter((plan) => onSale[plan])

  const start = `Academy is free until the last phase. Then a team pays one closing fee of ${ghsText(closingFees.project)} for its project.`

  return sold.length === 0
    ? start
    : `${start} See what ${sold.map((plan) => plans[plan].name).join(" and ")} ${sold.length === 1 ? "adds" : "add"}.`
}

export const START_HREF = pathAs("/sign-up", "student")

export const SUPERVISOR_HREF = pathAs("/sign-up", "lecturer")

// What works, and so what the public website shows. Something that is false is not on it at
// all, with no mark and no word about it. The stage that builds it sets it to true. The
// same for a route is `isOpen` in project-routes.ts.
export type WhatWorks = {
  // Both follow the one switch in plan-prices.ts.
  capstonePro: boolean
  studioAi: boolean
  // Every route has all its screens, from the first phase to the final approval.
  everyPhase: boolean
  dataDownload: boolean
  screenPdf: boolean
  // The report that is put together from the approved chapters.
  thesis: boolean
  portfolio: boolean
  // Paying the closing fee, and what that unlocks.
  closingPayment: boolean
  // What a paid plan adds.
  dataImport: boolean
  meetingCalendar: boolean
  emailBuilder: boolean
  aiHelpers: boolean
  aiMinutesSuggestions: boolean
  ownStandardsLibrary: boolean
  teamOverview: boolean
  clientPortal: boolean
}

export const whatWorks: WhatWorks = {
  capstonePro: plansOnSale.capstone_pro,
  studioAi: plansOnSale.studio_ai,
  everyPhase: true,
  dataDownload: true,
  screenPdf: true,
  thesis: true,
  portfolio: true,
  closingPayment: false,
  dataImport: true,
  meetingCalendar: true,
  emailBuilder: true,
  aiHelpers: false,
  aiMinutesSuggestions: false,
  ownStandardsLibrary: true,
  teamOverview: true,
  clientPortal: true,
}

// The paid plans the public website shows.
export const plansShown: PlansOnSale = {
  capstone_pro: whatWorks.capstonePro,
  studio_ai: whatWorks.studioAi,
}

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

// The routes a new project may take, as the website shows them. Takes them as input, so a
// test can close one.
export const routeCells = (shown: Record<ServiceTrack, Route> = routes) =>
  Object.values(shown)
    .filter(({ isOpen }) => isOpen)
    .map(({ track, name, phases, leavesOut }) => ({
      track,
      name,
      isFor: routeFor[track],
      phases: phases.map(phaseTitle),
      leavesOut,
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
  // The switch it waits for. One without a switch works.
  needs?: keyof WhatWorks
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
    needs: "everyPhase",
    cell: () => YES,
  },
  { name: "Supervisor's account", cell: () => "Free" },
  { name: "Standards and methods lookup", cell: () => YES },
  {
    name: "Download your data",
    needs: "dataDownload",
    cell: () => YES,
  },
  {
    name: "PDFs of your screens",
    needs: "screenPdf",
    cell: ({ pdfWithoutWatermark }) =>
      pdfWithoutWatermark ? "Clean" : "With a watermark",
  },
  {
    name: "Several supervisors",
    cell: ({ severalSupervisors }) => included(severalSupervisors),
  },
  {
    name: "Import data",
    needs: "dataImport",
    cell: ({ dataImport }) => included(dataImport),
  },
  {
    name: "Completeness check",
    cell: ({ completenessCheck }) => included(completenessCheck),
  },
  {
    name: "Meeting calendar",
    needs: "meetingCalendar",
    cell: ({ meetingCalendar }) => included(meetingCalendar),
  },
  {
    name: "Email builder",
    needs: "emailBuilder",
    cell: ({ emailBuilder }) => included(emailBuilder),
  },
  {
    name: "AI helpers",
    needs: "aiHelpers",
    cell: ({ aiHelpers }) => included(aiHelpers),
  },
  {
    name: "AI suggestions from minutes",
    needs: "aiMinutesSuggestions",
    cell: ({ aiMinutesSuggestions }) => included(aiMinutesSuggestions),
  },
  {
    name: "Own standards library",
    needs: "ownStandardsLibrary",
    cell: ({ ownStandardsLibrary }) => included(ownStandardsLibrary),
  },
  {
    name: "Team overview",
    needs: "teamOverview",
    cell: ({ teamOverview }) => included(teamOverview),
  },
  {
    name: "Client portal",
    needs: "clientPortal",
    cell: ({ clientPortal }) => included(clientPortal),
  },
]

type ComparedPlan = {
  key: PlanKey
  name: string
  shortName: string
  limits: Limits
}

const isShown = (key: PlanKey, paid: PlansOnSale) =>
  key === "academy_free" || paid[key]

// Academy Free and the paid plans of `paid`, side by side. A row that does not work is left
// out for every plan, and so is one that no plan shown has. Takes the plans as input, so a
// test can change a limit, and which paid ones to show: the public website and the page Plan
// of a workspace each say so.
export function comparePlans(
  compared: Record<PlanKey, ComparedPlan> = plans,
  paid: PlansOnSale = plansShown,
  works: WhatWorks = whatWorks
): Comparison<PlanKey> {
  const shown = Object.values(compared).filter(({ key }) => isShown(key, paid))

  return {
    columns: shown.map(({ key, name, shortName }) => ({
      key,
      name,
      shortName,
    })),
    rows: [
      { name: "For", cells: shown.map(({ key }) => planWords[key].isFor) },
      {
        name: "Price",
        cells: shown.map(({ key }) => planWords[key].prices.join(", ")),
      },
      ...planRows.flatMap(({ name, needs, cell }) => {
        const cells = shown.map(({ limits }) => cell(limits))
        const isThere = needs === undefined || works[needs]

        return isThere && cells.some((each) => each !== NO)
          ? [{ name, cells }]
          : []
      }),
    ],
  }
}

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

const lineNeeds: Partial<Record<LineName, keyof WhatWorks>> = {
  pdf: "screenPdf",
  aiHelpers: "aiHelpers",
  library: "ownStandardsLibrary",
  overview: "teamOverview",
}

// Five at most, the ones that tell the plans apart. The rest is on the page Plans.
const linesShown: Record<PlanKey, readonly LineName[]> = {
  academy_free: ["projects", "students", "supervisor", "pdf", "closingFee"],
  capstone_pro: ["projects", "students", "supervisors", "pdf", "closingFee"],
  studio_ai: ["projects", "aiHelpers", "library", "overview", "closingFee"],
}

// The plans in short, with only the lines that work. Takes the same as comparePlans, for the
// same reasons.
export const planCells = (
  shown: Record<PlanKey, ComparedPlan> = plans,
  paid: PlansOnSale = plansShown,
  works: WhatWorks = whatWorks
) =>
  Object.values(shown)
    .filter(({ key }) => isShown(key, paid))
    .map(({ key, name, limits }) => ({
      key,
      name,
      ...planWords[key],
      lines: linesShown[key].flatMap((line) => {
        const needs = lineNeeds[line]
        const text = lineOf[line](limits)

        return text === "" || (needs && !works[needs]) ? [] : [text]
      }),
    }))

// What there is from the first day without paying. The pictures beside it are in
// components/website/scenes/free-scenes.tsx.
export function freeCells(
  { activeProjects, studentsInTeam, pdfWithoutWatermark }: Limits = plans
    .academy_free.limits,
  works: WhatWorks = whatWorks
) {
  const pdf = pdfWithoutWatermark ? "a PDF" : "a PDF with a watermark"

  const cells = [
    {
      key: "phases",
      needs: "everyPhase",
      name: "Every phase",
      text: "Each one opens when your supervisor approves the one before.",
    },
    {
      key: "team",
      needs: undefined,
      name: lineOf.projects({ ...plans.academy_free.limits, activeProjects }),
      text: `${lineOf.students({ ...plans.academy_free.limits, studentsInTeam })}, each with a role.`,
    },
    {
      key: "standards",
      needs: undefined,
      name: "Standards and methods",
      text: "Look one up beside your work.",
    },
    {
      key: "data",
      needs: "dataDownload",
      name: "Your data",
      text: works.screenPdf
        ? `Download your answers, or a screen as ${pdf}.`
        : "Download your answers.",
    },
  ] as const

  return cells.filter(({ needs }) => needs === undefined || works[needs])
}

// How many students the website shows a fee divided between, the first one before anybody
// picks another.
const teamsShown = [4, 3, 2] as const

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
  splits: teamsShown.map((students) => ({
    students,
    shares: dividedBetween(fee * PESEWAS_IN_A_CEDI, students).map(pesewasText),
    text: splitText(students, fee * PESEWAS_IN_A_CEDI),
  })),
}))

export type ClosingFeeRow = (typeof closingFeeRows)[number]

// What paying it does and how it is paid, once it can be paid.
export const closingFeeLines = (works: WhatWorks = whatWorks): string[] =>
  works.closingPayment
    ? [
        "It unlocks the final approval, the clean thesis and the portfolio page.",
        "Teams can split it. Pay with Mobile Money, a card or a department voucher.",
      ]
    : []

const handInTiles = [
  {
    key: "thesis",
    text: "One report, put together from your approved work.",
  },
  {
    key: "portfolio",
    text: "A page to share with employers, once your team agrees.",
  },
] as const

// What a team hands in, by the switch of each.
export const handInShown = (works: WhatWorks = whatWorks) =>
  handInTiles.filter(({ key }) => works[key])
