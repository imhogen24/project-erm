import { DEMO_PATH } from "@/lib/project-paths"
import { START_HREF, SUPERVISOR_HREF } from "@/lib/website"
import { PLANS_PATH } from "@/lib/website-theme"

export type FootLink = { name: string; href: string }

export type Foot = {
  columns: { title: string; links: FootLink[] }[]
  // The quiet row under the columns, for Privacy and Terms once Academy has such pages.
  // Without a link the row is not there.
  row: FootLink[]
}

const COMPANY = "https://www.imhogen.com"

// Every link of the footer of the public website, the same on both pages. What it shares
// with the top bar has the same name there (siteLinks in website.ts). A link leads only to
// what exists.
export const footLinks: Foot = {
  columns: [
    {
      title: "Academy",
      links: [
        { name: "Routes", href: "/#routes" },
        { name: "Sample project", href: DEMO_PATH },
        { name: "Thesis and portfolio", href: "/#hand-in" },
        { name: "Supervisors", href: "/#supervisors" },
      ],
    },
    {
      title: "Get started",
      links: [
        { name: "Start a design project", href: START_HREF },
        { name: "Join as a supervisor", href: SUPERVISOR_HREF },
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
  row: [],
}
