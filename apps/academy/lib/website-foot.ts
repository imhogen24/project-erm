import {
  exploreLink,
  START_HREF,
  SUPERVISOR_HREF,
  type SiteLink,
} from "@/lib/website"
import {
  ABOUT_PATH,
  PLANS_PATH,
  PRIVACY_PATH,
  QUESTIONS_PATH,
  QUOTES_PATH,
  REFUNDS_PATH,
  TERMS_PATH,
} from "@/lib/website-theme"

export type FootLink = SiteLink

export type Foot = {
  columns: { title: string; links: FootLink[] }[]
  // The quiet row under the columns: the questions and the policies.
  row: FootLink[]
}

const COMPANY = "https://www.imhogen.com"

// Every link of the footer of the public website, the same on every page. What it shares
// with the top bar has the same name there (siteLinks in website.ts). A link leads only to
// what exists.
export const footLinks: Foot = {
  columns: [
    {
      title: "Academy",
      links: [
        { name: "Routes", href: "/#routes" },
        exploreLink,
        { name: "Thesis and portfolio", href: "/#hand-in" },
        { name: "Supervisors", href: "/#supervisors" },
        { name: "About", href: ABOUT_PATH },
      ],
    },
    {
      title: "Get started",
      links: [
        { name: "Start Project", href: START_HREF },
        { name: "Supervisor account", href: SUPERVISOR_HREF },
        { name: "Sign in", href: "/sign-in" },
        { name: "Plans", href: PLANS_PATH },
        { name: "Closing fee", href: `${PLANS_PATH}#closing-fee` },
      ],
    },
    {
      title: "IMHOGEN",
      links: [
        { name: "Company website", href: `${COMPANY}/` },
        {
          name: "Engineering and R&D",
          href: `${COMPANY}/research-and-development-and-business-improvement`,
        },
        {
          name: "Deployment and support",
          href: `${COMPANY}/tech-and-deployment`,
        },
        { name: "Blog", href: `${COMPANY}/blog` },
        // The company's own "Start a project", in words nobody takes for Academy's.
        { name: "Hire IMHOGEN", href: `${COMPANY}/start-project` },
      ],
    },
    {
      title: "Follow us",
      links: [
        { name: "LinkedIn", href: "https://www.linkedin.com/company/imho-ltd" },
        { name: "X", href: "https://x.com/theimhogen" },
        { name: "Instagram", href: "https://www.instagram.com/theimhogen" },
        { name: "Facebook", href: "https://www.facebook.com/theimhogen" },
      ],
    },
  ],
  row: [
    { name: "Questions", href: QUESTIONS_PATH },
    { name: "Terms", href: TERMS_PATH },
    { name: "Privacy", href: PRIVACY_PATH },
    { name: "Refunds", href: REFUNDS_PATH },
  ],
}

// Last in the quiet row, and there only while a quote is published.
export const quotesLink: FootLink = { name: "Feedback", href: QUOTES_PATH }
