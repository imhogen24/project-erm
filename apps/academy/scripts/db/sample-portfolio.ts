import type { Preview } from "./preview"
import { mensahBonsu } from "./seed-data"

// What the portfolio page of the finished sample project of RDP-410 holds, and the
// screens of this issue. It adds no project of its own.
export const SAMPLE_PORTFOLIO = {
  code: "sampgrater22",
  sharedOn: "2026-12-22",
  about:
    "A cassava grater for small processors, with a guard that stops the drum when it is lifted.",
  picture: {
    name: "P1.1 Design Brief: System boundary & context diagram",
    caption: "What belongs to the machine and what does not",
  },
} as const

export const portfolioPreviews: Preview[] = [
  {
    screen: "The portfolio page of a finished project (RDP-411)",
    path: `/p/${SAMPLE_PORTFOLIO.code}`,
    expect:
      "Opens signed out, with only the IMHOGEN logo above the sheet. Cassava Grater with Safety Guard, the badges Product design and Approved project, Final approval 21 Dec 2026, then Project (Final-Year Capstone; Mechanical, KNUST), the text about the project, one picture that opens large, Team of 2 students with Adjoa Sarpong and her three roles, the supervisor, and seven phases, each Approved with its day. Kojo Asare is nowhere on it. Check light, dark, the keyboard alone and 375px.",
  },
  {
    screen: "Portfolio of a project, as its leader (RDP-411)",
    loginAs: "portfolio.lead@university.example",
    path: "/projects/<the id of IGA-2026-410, from its tile>/portfolio",
    expect:
      "Portfolio is the last page in the project's menu, only on a finished project. Shared, since 22 Dec 2026, with View page and Stop sharing; the box Link with Copy; Names on the page with Adjoa Sarpong first (Name shown, Hide my name), Kojo Asare (Name not shown, no button) and Dr. K. Mensah-Bonsu last; and What the page shows, with Edit for the text and for the pictures. After Stop sharing, Share brings the same address back.",
  },
  {
    screen: "Portfolio of a project, as another student (RDP-411)",
    loginAs: "portfolio.member@university.example",
    path: "/projects/<the id of IGA-2026-410, from its tile>/portfolio",
    expect:
      "The same page with Show my name in Kojo Asare's own row, which asks first and shows the name with both roles, and Stop sharing, but no Edit and never Share. After Stop sharing, View page still opens for Kojo with the note Private, and signed out the page and its picture say Page not found. Reset the database afterwards.",
  },
  {
    screen: "A new portfolio after the final approval (RDP-411)",
    loginAs: mensahBonsu.email,
    path: "/projects/<the id of IGA-2026-410-2, from /reviews>/portfolio",
    expect:
      "Page not found until the final approval of Cassava Grater with Foot Pedal is given. Then Portfolio is in the menu, Private and empty, with Show my name in the supervisor's own row, and the bell asks to choose about the name. Reset the database afterwards.",
  },
  {
    screen: "Reuse as a template (RDP-446)",
    loginAs: "portfolio.member@university.example",
    path: "/projects/<the id of IGA-2026-410, from its tile>/portfolio",
    expect:
      'After Names on the page, the box Reuse as a template says "1 of 2 students agreed" with Agree, which asks "Let IMHOGEN reuse this work?" and makes it 2 of 2. Take back makes it 1 of 2 with no question. As supervisor.cl3@university.example the box has no button. Reset the database afterwards.',
  },
]
