import { closingFees, shareOf } from "@/lib/closing-fee"
import { PAYMENT_EXPIRES_AFTER_HOURS } from "@/lib/payment-expiry"
import { phaseTitle, routes } from "@/lib/project-routes"
import { teamKindNames } from "@/lib/supervisor-requests"
import { routeCells, whatWorks, type WhatWorks } from "@/lib/website"
import { QUESTIONS_PATH, REFUNDS_PATH } from "@/lib/website-theme"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"

import { CLOSING_FEE, FREE_PROJECT, PAID_PLANS, PAY_WITH } from "./facts"
import {
  contactSection,
  priceText,
  type TextPageContent,
  type TextSection,
} from "./text-page"

const LAST_RESEARCH_PHASE = phaseTitle(routes["AC-RD"].phases.at(-1)!).replace(
  /^P\d+ /,
  ""
)

// How a team pays, once it can.
const payments: TextSection = {
  id: "payments",
  title: "Payments, splitting and vouchers",
  blocks: [],
  parts: [
    {
      id: "how-to-pay",
      title: "How do we pay the closing fee or a paid plan?",
      blocks: [
        `With ${PAY_WITH}. A closing fee can also be paid with a voucher from your department.`,
      ],
    },
    {
      id: "split-the-fee",
      title: `Can our four-person team split the ${priceText(closingFees.project)} closing fee?`,
      blocks: [
        `Yes. The Project Lead chooses to split it when starting the payment, and each of four students then pays ${priceText(shareOf(closingFees.project))}. Every student gets an email that leads to the payment in Academy, and any student can pay what is left.`,
        [
          `A payment that was started and not finished expires after ${PAYMENT_EXPIRES_AFTER_HOURS} hours. Nothing is lost, and it can be started again. What happens when only some have paid is in the `,
          {
            text: "delivery and refund policy",
            href: `${REFUNDS_PATH}#split-payments`,
          },
          ".",
        ],
      ],
    },
  ],
}

// The page /faq. Takes what works, so a test can draw it with payments on and off.
export const questionsPage = (
  works: WhatWorks = whatWorks
): TextPageContent => ({
  path: QUESTIONS_PATH,
  title: "Questions.",
  second: "For students, supervisors and departments.",
  headTitle: "Questions and answers · IMHOGEN Academy",
  description:
    "What a project costs, which route to choose, how phases open, and what happens when a supervisor does not answer.",
  intro: [],
  sections: [
    {
      id: "plans",
      title: "Plans, prices and starting a project",
      blocks: [],
      parts: [
        {
          id: "pay-before-starting",
          title:
            "Do we have to pay before we can start our final-year project?",
          blocks: [
            `No. Academy Free has ${FREE_PROJECT}, and every phase before the last is free, with your supervisor's approvals.`,
            `With the last phase your team pays a closing fee once: ${CLOSING_FEE}. It unlocks the final approval, the thesis without a watermark, and sharing your portfolio page.`,
            `The paid plans are for more projects, larger teams and PDFs without a watermark from the first day: ${PAID_PLANS}. They include the closing fee while the plan runs.`,
          ],
        },
        {
          id: "supervisors-pay",
          title: "Do supervisors or lecturers ever have to pay?",
          blocks: [
            "No. Lecturers, advisors and confirmed mentors of student associations have a free account, for good. With it they review checks, comment on rows and approve phases for all their teams.",
          ],
        },
        {
          id: "association-project",
          title:
            "What if ours is a student association project, such as SAE or SPE, without a course lecturer?",
          blocks: [
            `Choose ${teamKindNames.student_association} as the kind of team when you set up the project. The association contact can then confirm an engineer from industry as your supervisor, also with an email address that is not a university's.`,
          ],
        },
      ],
    },
    {
      id: "routes",
      title: "Routes and phases",
      blocks: [],
      parts: [
        {
          id: "which-route",
          title: "Which of the four routes should our team choose?",
          blocks: [
            "Choose by what your project is about:",
            {
              facts: routeCells().map(({ name, isFor, phases }) => ({
                name,
                says: `${isFor}. ${phases.length} phases.`,
              })),
            },
          ],
        },
        {
          id: "locked-phases",
          title: "Why are later phases locked when we start?",
          blocks: [
            "Academy opens one phase at a time. The next one opens once the students in the three roles that phase asks for have signed it, and your supervisor has approved it. One student may hold several roles.",
            "So no team jumps into 3D modelling or fabrication before the specifications, the concepts and the calculations are checked.",
          ],
        },
        {
          id: "negative-result",
          title:
            "Can we still finish our thesis if our research says no, or our prototype fails a test at the end of the semester?",
          blocks: [
            `Yes. If research finds that the idea is not feasible, or that there is not enough evidence, or if experiments disprove it, your team can leave out the hardware and go on to ${LAST_RESEARCH_PHASE} with your supervisor's approval.`,
            "If a prototype or a proof of concept still fails a test of how well it works, your supervisor can approve Thesis only. Every safety check must have passed. You then explain what failed, and finish your thesis.",
          ],
        },
        {
          id: "research-into-design",
          title:
            "When a research project leads into a product or process design, is that one project or two?",
          blocks: [
            "Two linked projects. The research project closes with its own final approval. It can then start one or more design projects, already filled in with the results of your research.",
          ],
        },
      ],
    },
    ...(works.closingPayment ? [payments] : []),
    {
      id: "accounts",
      title: "Account security and support",
      blocks: [],
      parts: [
        {
          id: "approve-own-phase",
          title:
            "Can a student approve their own phase with a second email address?",
          blocks: [
            "No. Academy refuses a supervisor whose email address, phone number or account belongs to a student. A supervisor can approve only once the department contact, the association contact or IMHOGEN has confirmed them.",
          ],
        },
        {
          id: "silent-supervisor",
          title: "What if our supervisor stops answering during a review?",
          blocks: [
            `After ${SILENT_AFTER_WORKING_DAYS} working days without an answer your team can ask for another supervisor. The department contact, the association contact or IMHOGEN decides. Earlier approvals stay.`,
          ],
        },
      ],
    },
    contactSection,
  ],
})
