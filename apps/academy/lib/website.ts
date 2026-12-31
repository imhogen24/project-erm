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
import {
  firstLength,
  passLengths,
  planPrices,
  type PassLength,
  type PlansOnSale,
} from "@/lib/plan-prices"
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

export const plansDescription =
  "Compare Academy Free, Capstone Pro and Studio AI row by row, and see the closing fee a team pays once per project."

export const START_HREF = pathAs("/sign-up", "student")

export const SUPERVISOR_HREF = pathAs("/sign-up", "lecturer")

// What works, and so what the app and the public website show. Something that is false is
// not there at all, with no mark and no word about it, but for the two AI rows of the public
// plans (`publicWorks`). The stage that builds it sets it to true. The
// same for a route is `isOpen` in project-routes.ts.
export type WhatWorks = {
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
  // Words from feedback, shown to the public with their writer's role and institution.
  publicQuotes: boolean
}

export const whatWorks: WhatWorks = {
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
  publicQuotes: false,
}

// The public website always shows all three plans.
const allPlans: PlansOnSale = { capstone_pro: true, studio_ai: true }

// The public website lists what is sold as Studio AI whole. Nobody can buy that plan before
// these two work, which website.test.ts holds.
const publicWorks: WhatWorks = {
  ...whatWorks,
  aiHelpers: true,
  aiMinutesSuggestions: true,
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

// The links of the top bar and the phone's Menu, the same on every page. One with a `#`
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

// The groups of the comparison on /plans, in their order.
const groups = [
  "The plan",
  "Projects and team",
  "Your work",
  "Supervisors and clients",
  "Help",
] as const

type Group = (typeof groups)[number]

const included = (value: boolean) => (value ? YES : NO)

type Compared = {
  name: string
  group: Group
  // The switch it waits for. One without a switch works.
  needs?: keyof WhatWorks
  cell: (limits: Limits) => string
}

// Every row that follows a plan's limits, and the four that are the same on every plan
// and have no limit in the code.
const planRows: readonly Compared[] = [
  {
    name: "Closing fee, once per project",
    group: "The plan",
    cell: ({ paysClosingFee }) =>
      paysClosingFee
        ? `${ghsText(closingFees.project)}, or ${ghsText(closingFees.researchWithDesign)} for research with a linked design`
        : "Included",
  },
  {
    name: "Active projects",
    group: "Projects and team",
    cell: ({ activeProjects }) =>
      activeProjects === null ? NO_LIMIT : `${activeProjects}`,
  },
  {
    name: "Students in a team",
    group: "Projects and team",
    cell: ({ studentsInTeam }) =>
      studentsInTeam === null ? NO_LIMIT : `Up to ${studentsInTeam}`,
  },
  {
    name: "Every phase, with your supervisor's approval",
    group: "Your work",
    needs: "everyPhase",
    cell: () => YES,
  },
  {
    name: "Supervisor's account",
    group: "Supervisors and clients",
    cell: () => "Free",
  },
  { name: "Standards and methods lookup", group: "Your work", cell: () => YES },
  {
    name: "Download your data",
    group: "Your work",
    needs: "dataDownload",
    cell: () => YES,
  },
  {
    name: "PDFs of your screens",
    group: "Your work",
    needs: "screenPdf",
    cell: ({ pdfWithoutWatermark }) =>
      pdfWithoutWatermark ? "Clean" : "With a watermark",
  },
  {
    name: "Several supervisors",
    group: "Supervisors and clients",
    cell: ({ severalSupervisors }) => included(severalSupervisors),
  },
  {
    name: "Import data",
    group: "Your work",
    needs: "dataImport",
    cell: ({ dataImport }) => included(dataImport),
  },
  {
    name: "Completeness check",
    group: "Help",
    cell: ({ completenessCheck }) => included(completenessCheck),
  },
  {
    name: "Meeting calendar",
    group: "Supervisors and clients",
    needs: "meetingCalendar",
    cell: ({ meetingCalendar }) => included(meetingCalendar),
  },
  {
    name: "Email builder",
    group: "Help",
    needs: "emailBuilder",
    cell: ({ emailBuilder }) => included(emailBuilder),
  },
  {
    name: "AI helpers",
    group: "Help",
    needs: "aiHelpers",
    cell: ({ aiHelpers }) => included(aiHelpers),
  },
  {
    name: "AI suggestions from minutes",
    group: "Help",
    needs: "aiMinutesSuggestions",
    cell: ({ aiMinutesSuggestions }) => included(aiMinutesSuggestions),
  },
  {
    name: "Own standards library",
    group: "Your work",
    needs: "ownStandardsLibrary",
    cell: ({ ownStandardsLibrary }) => included(ownStandardsLibrary),
  },
  {
    name: "Team overview",
    group: "Projects and team",
    needs: "teamOverview",
    cell: ({ teamOverview }) => included(teamOverview),
  },
  {
    name: "Client portal",
    group: "Supervisors and clients",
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
// test can change a limit, and which paid ones to show.
export function comparePlans(
  compared: Record<PlanKey, ComparedPlan> = plans,
  paid: PlansOnSale = allPlans,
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
      {
        name: "For",
        group: "The plan",
        cells: shown.map(({ key }) => planWords[key].isFor),
      },
      {
        name: "Price",
        group: "The plan",
        cells: shown.map(({ key }) => planWords[key].prices.join(", ")),
      },
      ...planRows.flatMap(({ name, group, needs, cell }) => {
        const cells = shown.map(({ limits }) => cell(limits))
        const isThere = needs === undefined || works[needs]

        return isThere && cells.some((each) => each !== NO)
          ? [{ name, group, cells }]
          : []
      }),
    ],
  }
}

// Every row of the three plans as the public website and the page Plan of a workspace compare
// them, in the order of their groups.
export function publicComparison(): Comparison<PlanKey> {
  const { columns, rows } = comparePlans(plans, allPlans, publicWorks)

  return {
    columns,
    rows: rows.toSorted(
      (one, other) =>
        groups.findIndex((each) => each === one.group) -
        groups.findIndex((each) => each === other.group)
    ),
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
  phases: () => "Every phase, with your supervisor's approval",
  supervisor: () => "Your supervisor's account is free",
  supervisors: ({ severalSupervisors }) =>
    severalSupervisors ? "Several supervisors" : "",
  pdf: ({ pdfWithoutWatermark }) =>
    pdfWithoutWatermark ? "PDFs without a watermark" : "PDFs with a watermark",
  completeness: ({ completenessCheck }) =>
    completenessCheck ? "Completeness check" : "",
  aiHelpers: ({ aiHelpers }) => (aiHelpers ? "AI helpers" : ""),
  aiMinutes: ({ aiMinutesSuggestions }) =>
    aiMinutesSuggestions ? "AI suggestions from minutes" : "",
  library: ({ ownStandardsLibrary }) =>
    ownStandardsLibrary ? "Own standards library" : "",
  overview: ({ teamOverview }) => (teamOverview ? "Team overview" : ""),
  clients: ({ clientPortal }) => (clientPortal ? "Client portal" : ""),
  closingFee: ({ paysClosingFee }) =>
    paysClosingFee
      ? `A closing fee of ${ghsText(closingFees.project)} for one project`
      : "Closing fee included",
} satisfies Record<string, (limits: Limits) => string>

type LineName = keyof typeof lineOf

const lineNeeds: Partial<Record<LineName, keyof WhatWorks>> = {
  phases: "everyPhase",
  pdf: "screenPdf",
  aiHelpers: "aiHelpers",
  aiMinutes: "aiMinutesSuggestions",
  library: "ownStandardsLibrary",
  overview: "teamOverview",
  clients: "clientPortal",
}

// The lines of each plan. On the landing page five at most, the ones that tell the plans
// apart, each plan for itself.
const shortLines: Record<PlanKey, readonly LineName[]> = {
  academy_free: ["projects", "students", "supervisor", "pdf", "closingFee"],
  capstone_pro: ["projects", "students", "supervisors", "pdf", "closingFee"],
  studio_ai: ["projects", "aiHelpers", "library", "overview", "closingFee"],
}

// On /plans six at most, and only what a plan has more than the one before it.
const addedLines: Record<PlanKey, readonly LineName[]> = {
  academy_free: [
    "projects",
    "students",
    "phases",
    "supervisor",
    "pdf",
    "closingFee",
  ],
  capstone_pro: [
    "projects",
    "students",
    "supervisors",
    "completeness",
    "pdf",
    "closingFee",
  ],
  studio_ai: [
    "projects",
    "aiHelpers",
    "aiMinutes",
    "library",
    "overview",
    "clients",
  ],
}

export type PlanPrice = { weeks: PassLength; amount: string; time: string }

// No line ends between GHS and the number.
const priceOf = (plan: PlanKey, weeks: PassLength): PlanPrice =>
  plan === "academy_free"
    ? { weeks, amount: "Free", time: "until the last phase" }
    : {
        weeks,
        amount: ghsText(planPrices[plan][weeks]).replace(" ", "\u00a0"),
        time: `for ${weeks} weeks`,
      }

// The three plans in short, with only the lines that work. Takes the plans as input, so a
// test can change a limit.
export function planCells({
  isShort = false,
  shown = plans,
  works = publicWorks,
}: {
  // As on the landing page.
  isShort?: boolean
  shown?: Record<PlanKey, ComparedPlan>
  works?: WhatWorks
} = {}) {
  const linesShown = isShort ? shortLines : addedLines
  const all = Object.values(shown)

  return all.map(({ key, name, limits }, index) => ({
    key,
    name,
    isFor: planWords[key].isFor,
    // The one a visitor sees first, then the others.
    prices: passLengths
      .map((weeks) => priceOf(key, weeks))
      .toSorted(
        (one, other) =>
          Number(other.weeks === firstLength()) -
          Number(one.weeks === firstLength())
      ),
    // Over the lines, so that nobody reads a thing twice.
    before:
      index === 0
        ? `${name} has`
        : `Everything in ${all[index - 1]!.name}, and`,
    lines: linesShown[key].flatMap((line) => {
      const needs = lineNeeds[line]
      const text = lineOf[line](limits)

      return text === "" || (needs && !works[needs]) ? [] : [text]
    }),
  }))
}

export type PlanCell = ReturnType<typeof planCells>[number]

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

// The closing fee in one line, for the page Plan of a workspace.
export function closingFeeLine(
  shown: Record<PlanKey, ComparedPlan> = plans
): string {
  const including = Object.values(shown)
    .filter(({ limits }) => !limits.paysClosingFee)
    .map(({ name }) => name)

  return `The closing fee is ${ghsText(closingFees.project)} for one project. ${including.join(" and ")} include it.`
}

// What paying it does and how it is paid, once it can be paid.
export const closingFeeParts = (
  works: WhatWorks = whatWorks
): { name: string; says: string }[] =>
  works.closingPayment
    ? [
        {
          name: "What it unlocks",
          says: "The final approval, the thesis without a watermark, and sharing your portfolio page.",
        },
        {
          name: "Split it",
          says: "The Project Lead starts the payment and chooses to split it. It is divided equally between the students on the team, and each gets an email and a notification that lead to the payment. Everyone on the team sees who has paid, and any student can pay what is left.",
        },
        {
          name: "How to pay",
          says: "With Mobile Money (MTN, Telecel, AirtelTigo) or a bank card, through Paystack.",
        },
        {
          name: "Department voucher",
          says: `A department that pays for at least ${LEAST_DEPARTMENT_TEAMS} teams gets one code. The Project Lead types it in, and it pays the whole closing fee of that project.`,
        },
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
