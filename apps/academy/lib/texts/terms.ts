import { closingFees, LEAST_DEPARTMENT_TEAMS } from "@/lib/closing-fee"
import { contact } from "@/lib/contact"
import { PRIVACY_PATH, REFUNDS_PATH, TERMS_PATH } from "@/lib/website-theme"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"

import {
  CLOSING_FEE,
  FREE_PROJECT,
  PAID_PLANS,
  PAY_WITH,
  REUSE,
  ROUTES,
} from "./facts"
import {
  contactSection,
  emailLink,
  priceText,
  type TextPageContent,
} from "./text-page"

// Whoever changes these terms changes this day with them.
const IN_EFFECT_FROM = "2026-12-31"

// The page /terms-of-service.
export const termsPage = (): TextPageContent => ({
  path: TERMS_PATH,
  title: "Terms of service.",
  headTitle: "Terms of service · IMHOGEN Academy",
  description:
    "The rules for using IMHOGEN Academy: accounts and supervisors, plans and fees, who owns the work, and what is not allowed.",
  inEffectFrom: IN_EFFECT_FROM,
  intro: [
    `${contact.company} (Innovate Make & Have Ours), ${contact.address}, runs IMHOGEN Academy at academy.imhogen.com.`,
    "By creating an account, starting a project or making a payment in Academy, you agree to these terms.",
    [
      "What Academy keeps about you is in the ",
      { text: "privacy policy", href: PRIVACY_PATH },
      ".",
    ],
  ],
  isNumbered: true,
  sections: [
    {
      id: "service",
      title: "The service",
      blocks: [
        `Academy is a web app for doing and documenting engineering projects. It has four routes: ${ROUTES}.`,
        "It gives a team structured templates, checks of its requirements, phases that open with an approval, a place for the minutes of meetings, and a thesis put together from the approved work.",
        `${contact.company} does not make a team's prototype, and takes on no engineering liability for hardware that students build or for the running of a plant.`,
      ],
    },
    {
      id: "accounts",
      title: "Accounts and supervisors",
      blocks: [
        {
          facts: [
            {
              name: "True details",
              says: "You give your true full name, email address, phone number, and university or association.",
            },
            {
              name: "A confirmed supervisor",
              says: "Every project has a supervisor or mentor who is confirmed first. For a university course the department contact confirms them, for a student association, such as a chapter of SAE or SPE, the association contact, and for an independent team IMHOGEN.",
            },
            {
              name: "Nobody approves their own work",
              says: "A student may not invite themselves as the supervisor, use another email address to do so, or try in any other way to approve a phase of their own project. An approval made like that does not count, and IMHOGEN suspends the account.",
            },
            {
              name: "A supervisor who does not answer",
              says: `After ${SILENT_AFTER_WORKING_DAYS} working days without an answer the team can ask for another supervisor. The department contact, the association contact or IMHOGEN decides. Earlier approvals stay.`,
            },
          ],
        },
      ],
    },
    {
      id: "plans-and-fees",
      title: "Plans, closing fee and payment",
      blocks: [
        {
          facts: [
            {
              name: "Academy Free",
              says: `${FREE_PROJECT}. Every phase before the last is free.`,
            },
            {
              name: "Closing fee",
              says: `On Academy Free a team pays it once, with the last phase: ${CLOSING_FEE}. It unlocks the final approval, the thesis without a watermark, and sharing the portfolio page. After the final approval the project can only be read. A voucher from the department pays the fee too: a department that pays for at least ${LEAST_DEPARTMENT_TEAMS} teams pays ${priceText(closingFees.departmentTeam)} a team.`,
            },
            {
              name: "Paid plans",
              says: `${PAID_PLANS}. They include the closing fee while the plan runs.`,
            },
            {
              name: "Supervisors",
              says: "A supervisor's account is free, for good.",
            },
            {
              name: "Payment",
              says: `Payments are made with ${PAY_WITH}. ${contact.company} does not store the details of your card or your Mobile Money account.`,
            },
          ],
        },
        [
          "When something is delivered, and when money goes back, is in the ",
          { text: "delivery and refund policy", href: REFUNDS_PATH },
          ".",
        ],
      ],
    },
    {
      id: "ownership",
      title: "Who owns the work",
      blocks: [
        "The student team and its institution, by the rules of the university, keep the ownership of their designs, CAD files, test logs and theses.",
        `${contact.company} keeps all rights to the Academy software, the structure of its workbooks, and its research, development and business improvement method.`,
        REUSE,
      ],
    },
    {
      id: "use-and-liability",
      title: "Fair use, liability and law",
      blocks: [
        "You may not get around the locks between phases, copy the structure of the platform without permission, or hand in a safety checklist of a workshop or a lab that is not accurate.",
        `As far as the law allows, the total liability of ${contact.company} for any claim about Academy is not more than what the project team of the person who claims has paid in the 12 months before it.`,
        [
          "The laws of the Republic of Ghana apply to these terms. For questions about them, write to ",
          emailLink,
          ".",
        ],
      ],
    },
    contactSection,
  ],
})
