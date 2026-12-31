import { contact } from "@/lib/contact"
import { PAYMENT_EXPIRES_AFTER_HOURS } from "@/lib/payment-expiry"
import { PRIVACY_PATH, REFUNDS_PATH, TERMS_PATH } from "@/lib/website-theme"

import { contactSection, emailLink, type TextPageContent } from "./text-page"

// Whoever changes this policy changes this day with it.
const IN_EFFECT_FROM = "2026-12-31"

const DAYS_TO_ASK = 14

// The page /delivery-and-refund-policy.
export const refundsPage = (): TextPageContent => ({
  path: REFUNDS_PATH,
  title: "Delivery and refund policy.",
  headTitle: "Delivery and refund policy · IMHOGEN Academy",
  description:
    "When you get what you paid for in IMHOGEN Academy, what happens to a payment that is not finished, and when and how money goes back.",
  inEffectFrom: IN_EFFECT_FROM,
  intro: [
    `${contact.company} (Innovate Make & Have Ours), ${contact.address}, runs IMHOGEN Academy at academy.imhogen.com.`,
    "Everything Academy delivers is digital: software in your browser and documents to download. Nothing is sent by post or courier.",
    [
      "This policy goes with the ",
      { text: "terms of service", href: TERMS_PATH },
      " and the ",
      { text: "privacy policy", href: PRIVACY_PATH },
      ".",
    ],
  ],
  isNumbered: true,
  sections: [
    {
      id: "delivery",
      title: "What is delivered, and when",
      blocks: [
        {
          table: {
            label: "What is delivered, how and when",
            columns: ["What", "How", "When"],
            rows: [
              [
                "The workspace, and supervisors' accounts",
                "In Academy, in your browser",
                "As soon as the email is confirmed and the account is set up",
              ],
              [
                "The thesis as a PDF without a watermark",
                "A download from the last phase",
                "As soon as the closing fee is paid in full or a voucher is used",
              ],
              [
                "The finished project, which can then only be read, and its portfolio page",
                "In Academy, and a link at academy.imhogen.com/p/…",
                "At the final approval, once the closing fee is paid in full. The page stays private until the team shares it",
              ],
              [
                "Department vouchers",
                "A code in Academy, for the department contact",
                "Within 1 business day after IMHOGEN has received the payment",
              ],
            ],
          },
        },
      ],
    },
    {
      id: "split-payments",
      title: "Split and unfinished payments",
      blocks: [
        {
          facts: [
            {
              name: "A payment that was not finished",
              says: `It expires after ${PAYMENT_EXPIRES_AFTER_HOURS} hours. Nothing is lost, and it can be started again at no extra cost.`,
            },
            {
              name: "Only some have paid",
              says: [
                `If some students have paid their share and the team decides not to pay the rest this semester, those who paid can write to `,
                emailLink,
                ` within ${DAYS_TO_ASK} calendar days. They can ask for more time, or for their share back.`,
              ],
            },
          ],
        },
      ],
    },
    {
      id: "refunds",
      title: "Cancelling and refunds",
      blocks: [
        "Every phase before the last is free, so a team pays the closing fee only when it is ready to close its project. Once the fee is paid in full and the thesis without a watermark or the portfolio page is there, it does not go back, except in these cases:",
        {
          facts: [
            {
              name: "Charged twice or by mistake",
              says: "A student or a team was charged twice for the same project or the same share.",
            },
            {
              name: "48 hours without the thesis",
              says: "A fault in Academy keeps the team from its thesis without a watermark, or from closing the project, for more than 48 hours after the fee was paid in full, and IMHOGEN cannot solve it.",
            },
            {
              name: "A split that was never completed",
              says: "Shares were paid, and the team cancels before the fee is paid in full.",
            },
          ],
        },
      ],
      parts: [
        {
          id: "plans",
          title: "Capstone Pro and Studio AI",
          blocks: [
            "A plan that is not paid in full can be cancelled, and what was paid goes back. For a plan that is paid in full the same cases count as for the closing fee.",
          ],
        },
        {
          id: "ask-for-a-refund",
          title: "How to ask for a refund",
          blocks: [
            [
              "Write to ",
              emailLink,
              ` within ${DAYS_TO_ASK} calendar days of the payment, with:`,
            ],
            {
              facts: [
                {
                  name: "The project ID",
                  says: "Such as IGA-2026-001. It is on the project's page.",
                },
                {
                  name: "The Paystack reference",
                  says: "It is in the receipt from Paystack.",
                },
                { name: "The reason", says: "In a sentence or two." },
              ],
            },
            "An approved refund goes back through Paystack, the way it was paid, and arrives within 5 to 10 business days.",
            "After a refund of the closing fee the thesis has its watermark again and the portfolio page is private. A final approval stays, and no work is lost.",
          ],
        },
      ],
    },
    contactSection,
  ],
})
