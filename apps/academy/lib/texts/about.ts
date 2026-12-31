import { routeCells } from "@/lib/website"
import { teamKindNames } from "@/lib/supervisor-requests"
import { ABOUT_PATH } from "@/lib/website-theme"

import { contactSection, type TextPageContent } from "./text-page"

// The page /about.
export const aboutPage = (): TextPageContent => ({
  path: ABOUT_PATH,
  title: "About Academy.",
  second: "Engineering ideas into impact.",
  headTitle: "About IMHOGEN Academy",
  description:
    "Who runs IMHOGEN Academy, the story behind it, and how it takes student engineering teams from a first brief to a thesis.",
  intro: [
    "IMHOGEN Academy is a web app where student teams do their final-year engineering project, phase by phase, with a supervisor's approval. IMHOGEN LTD (Innovate Make & Have Ours) builds and runs it.",
    "Our mission is to bridge engineering education and industrial practice. University teams, student associations and supervisors get one disciplined place to take a project from the first problem to a tested prototype, a process design and a thesis that is ready to defend.",
  ],
  sections: [
    {
      id: "story",
      title: "Our story",
      blocks: [
        "IMHOGEN began as a CAD bureau at the Kwame Nkrumah University of Science and Technology (KNUST) in 2018 and 2019. In 2021 it became a company in Kumasi, Ghana: Innovate Make & Have Ours Ltd, or IMHOGEN LTD.",
        "Working beside engineering students, workshops and industry, our team saw the same thing again and again. Engineering teams rarely fail for lack of ideas or ambition. They fail because they jump into 3D modelling or fabrication before the specifications, the concepts and the calculations are clear.",
      ],
    },
    {
      id: "method",
      title: "The method",
      blocks: [
        "Academy puts IMHOGEN's own research, development and business improvement method into an app made for student teams. The method rests on systematic engineering design and draws on three standards:",
        {
          facts: [
            {
              name: "ISO/IEC/IEEE 29148:2018",
              says: "How requirements are written",
            },
            {
              name: "ASME V&V 10-2019",
              says: "How a simulation is checked",
            },
            { name: "NASA NPR 7123.1B", says: "How a project is reviewed" },
          ],
        },
      ],
    },
    {
      id: "what-it-covers",
      title: "What Academy covers",
      blocks: [
        "First a team sets up its project: a short brief, a role for each student, a confirmed supervisor, and dates agreed with the supervisor. The work then goes in two-week cycles, along one of four routes:",
        {
          facts: routeCells().map(({ name, isFor, phases }) => ({
            name,
            says: `${isFor}. ${phases.length} phases.`,
          })),
        },
        "On every route Academy keeps the requirements, the calculations, the checks, the approvals and the minutes of meetings together, and puts the thesis together from the approved work.",
      ],
    },
    {
      id: "software",
      title: "Software, not hardware",
      blocks: [
        "Academy is software. IMHOGEN does not sell hardware through it. A team builds its own prototype.",
      ],
    },
    {
      id: "teams",
      title: "Who it is for",
      blocks: [
        "Three kinds of team work in Academy. Each has its own way to confirm that a supervisor is who they say they are.",
        {
          facts: [
            {
              name: teamKindNames.university_course,
              says: "Capstone and design courses. The department contact confirms the supervisor.",
            },
            {
              name: teamKindNames.student_association,
              says: "Groups such as SAE, SPE and associations of mechanical engineering students. The association contact confirms the supervisor, who can be an expert from industry.",
            },
            {
              name: teamKindNames.independent,
              says: "Teams with a mentor of their own. IMHOGEN confirms the mentor.",
            },
          ],
        },
      ],
    },
    contactSection,
  ],
})
