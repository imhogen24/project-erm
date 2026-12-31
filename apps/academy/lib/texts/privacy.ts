import { contact } from "@/lib/contact"
import { roleNames, teamRoles } from "@/lib/role-names"
import { whatWorks } from "@/lib/website"
import {
  PRIVACY_PATH,
  QUESTIONS_PATH,
  REFUNDS_PATH,
  TERMS_PATH,
} from "@/lib/website-theme"

import { REUSE } from "./facts"
import {
  contactSection,
  emailLink,
  listText,
  type TextPageContent,
  type TextSection,
} from "./text-page"

// Whoever changes this policy changes this day with it.
const IN_EFFECT_FROM = "2026-12-31"

const ROLES = listText(
  [roleNames.PL, ...teamRoles.map((role) => roleNames[role]), roleNames.SUP],
  "or"
)

const ai: TextSection = {
  id: "ai",
  title: "AI helpers",
  blocks: [
    "On Studio AI, when a student asks an AI helper, the parts of the project it needs go to Anthropic, the company that runs the AI.",
    "For suggestions from minutes, that includes the text of the minutes, the transcript of the meeting if a student adds one, and the names and roles of the team. Academy does not store the transcript, only the short quote from the minutes or the transcript that a suggestion rests on.",
    "The AI only suggests. A person decides.",
  ],
}

// The page /privacy-policy. `asksAi` is whether requests really go to Anthropic
// (server/ai/ai-mode.ts); without that nothing is sent, and nothing is said of it.
// `hasQuotes` is whether words from feedback can be published at all.
export const privacyPage = ({
  asksAi,
  hasQuotes = whatWorks.publicQuotes,
}: {
  asksAi: boolean
  hasQuotes?: boolean
}): TextPageContent => ({
  path: PRIVACY_PATH,
  title: "Privacy policy.",
  headTitle: "Privacy policy · IMHOGEN Academy",
  description:
    "What IMHOGEN Academy keeps about you, what it is used for, who else handles it, and how to have it corrected or deleted.",
  inEffectFrom: IN_EFFECT_FROM,
  intro: [
    `${contact.company}, ${contact.address}, runs IMHOGEN Academy at academy.imhogen.com, and respects the privacy of the students, supervisors and department contacts who use it.`,
    [
      "This policy says what Academy keeps and why. The rules for using it are in the ",
      { text: "terms of service", href: TERMS_PATH },
      ".",
    ],
  ],
  isNumbered: true,
  sections: [
    {
      id: "what-we-keep",
      title: "What Academy keeps",
      blocks: [
        {
          facts: [
            {
              name: "Your account",
              says: `Your full name, email address, phone number, university and department or student association, and your role in a project: ${ROLES}.`,
            },
            {
              name: "Your project",
              says: "Requirements, scores of concepts, calculations, pictures and drawings you upload, comments, the project emails your team sends from Academy, and the minutes of meetings, with who was there, the time zone of the meeting, and whether everyone agreed to a recording.",
            },
            {
              name: "Your open and pinned pages",
              says: "Which screens and minutes you have open in a project, when you opened and last looked at them, and the pages you pinned to your menu. Only you see them in Academy.",
            },
            {
              name: "Your payments",
              says: "What was paid for (a closing fee, Capstone Pro, Studio AI or a department voucher), who has paid their share, and the reference of each payment. Paystack alone handles the details of your card or your Mobile Money account.",
            },
            {
              name: "Your feedback",
              says: `How you rate Academy, what you write about it, the screenshot you add${hasQuotes ? ", and whether you allow a quote" : ""}. The staff of ${contact.company} read it.${hasQuotes ? " A quote on the Academy website shows your words with your role and institution, never your name. You can take your permission back on the page Feedback at any time." : ""}`,
            },
            {
              name: "Your sign-ins",
              says: "The internet address and the browser of each sign-in.",
            },
            {
              name: "Your answer about the questions page",
              says: [
                "If you answer the question at the end of the page ",
                { text: "Questions", href: QUESTIONS_PATH },
                ", Academy counts the answer without knowing who gave it. To stop misuse it keeps a code made from your network address for about a day, never the address itself.",
              ],
            },
          ],
        },
      ],
      parts: [
        {
          id: "cookies",
          title: "Cookies",
          blocks: [
            "Academy uses only the cookies it needs. One keeps you signed in, one recognises the browser you signed up with, and one remembers if the side navigation is open. Your browser also remembers whether you chose light or dark.",
            "No cookie is for advertising or for measuring visitors.",
          ],
        },
      ],
    },
    {
      id: "how-we-use-it",
      title: "What it is used for",
      blocks: [
        "Academy uses personal data only to run your workspace, to make sure that a confirmed supervisor approves each phase, to keep a record of approvals that nobody can change, to handle payments and vouchers, to make your thesis, to show your portfolio page if you share it, and to answer when you ask for help.",
      ],
      parts: [
        {
          id: "who-works-for-academy",
          title: "Companies that work for Academy",
          blocks: [
            "Some companies handle data for Academy, and only to run it: those that host the app and its data, keep its files and send its emails.",
            [
              "Paystack handles the payments. It gets the payer's email address, the amount and a reference. When money goes back is in the ",
              { text: "delivery and refund policy", href: REFUNDS_PATH },
              ".",
            ],
          ],
        },
      ],
    },
    {
      id: "portfolio-and-reuse",
      title: "Portfolio page and reuse",
      blocks: [
        {
          facts: [
            {
              name: "Your team shares the page",
              says: "Final approval makes the portfolio page, and it stays private until the team shares it. A student's name shows only if that student agrees.",
            },
            {
              name: "What is private stays private",
              says: "Comments, what a supervisor asked to change, and grades are never on a portfolio page.",
            },
            { name: "Reuse only if everyone agrees", says: REUSE },
            {
              name: "No sale of data",
              says: `${contact.company} never sells, rents or trades the data of students or supervisors, to advertisers or to anyone else.`,
            },
          ],
        },
      ],
    },
    {
      id: "your-rights",
      title: "How long it is kept, and your rights",
      blocks: [
        "A finished project and its portfolio page are kept, so that graduates can show their work to employers. Your team can stop sharing the page at any time, and you can ask for the page to be deleted.",
        [
          "You can ask to see, correct or delete your personal data by writing to ",
          emailLink,
          ". The record of who approved what stays whole, because a university may need it.",
        ],
      ],
    },
    ...(asksAi ? [ai] : []),
    contactSection,
  ],
})
