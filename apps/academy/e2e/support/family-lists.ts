// What the two tests of the family leave alone: app/family.test.ts, which reads the code,
// and e2e/family.spec.ts, which measures what is drawn. Each is a file or a folder of
// apps/academy. A screen that is on neither list is read and measured.

// What differs for a good reason, each with that reason.
export const DIFFERS = {
  "app/page.tsx": "The landing page has large words and scenes of its own.",
  "app/plans": "The landing page has large words and scenes of its own.",
  "components/website":
    "The landing page has large words and scenes of its own.",
  "app/website.css": "The landing page has large words and scenes of its own.",
  "app/plans.css": "The landing page has large words and scenes of its own.",
  "app/look.css": "The landing page has large words and scenes of its own.",
  "components/look/look-button.tsx": "The button of the landing page.",
  "components/look/frame.tsx": "A part of the landing page.",
  "app/look-scale.css": "Here the sizes get their names.",
} as const satisfies Record<string, string>

// Rules of a stylesheet that draw something, by how their selector begins, each with what
// it draws. Its sizes are those of the drawing.
export const DRAWS = {
  ".look-wait-days": "A chart: a bar for each day of waiting.",
  ".look-lane": "A chart: the bars of a semester.",
  ".look-calendar": "A chart: the bars of a semester.",
  ".look-ghost": "The bars of what is still being read.",
  ".look-poster-ring": "The ring of /design as large as a poster.",
  ".look-ring-sheet": "The rings of /design, large enough to study.",
} as const satisfies Record<string, string>

// Screens and parts that go over in the next issue, which empties this list.
export const NOT_YET: readonly string[] = [
  "app/look-work.css",
  "app/(app)/finance",
  "app/(app)/groups",
  "app/(app)/inbox",
  "app/(app)/invitations",
  "app/(app)/projects/page.tsx",
  "app/(app)/projects/[projectId]/calendar",
  "app/(app)/projects/[projectId]/closing-fee",
  "app/(app)/projects/[projectId]/emails",
  "app/(app)/projects/[projectId]/form",
  "app/(app)/projects/[projectId]/limits",
  "app/(app)/projects/[projectId]/linked",
  "app/(app)/projects/[projectId]/meetings",
  "app/(app)/projects/[projectId]/phases/[workbook]/completeness",
  "app/(app)/projects/[projectId]/portfolio",
  "app/(app)/projects/[projectId]/team",
  "app/(app)/projects/[projectId]/thesis",
  "app/(app)/projects/[projectId]/tools",
  "app/(app)/projects/[projectId]/work",
  "app/(app)/reviews",
  "app/(app)/shared",
  "app/(app)/supervisors",
  "app/(app)/w",
  "app/demo/tools",
  "app/p",
  "app/practice-payment",
  "app/practice-refund",
  "app/sign-in",
  "app/sign-up",
  "app/verify-email",
  "app/welcome",
  "components/ai",
  "components/closing-fee",
  "components/emails",
  "components/finance",
  "components/groups",
  "components/inbox",
  "components/limits",
  "components/linked",
  "components/look/entrance.tsx",
  "components/look/mark.tsx",
  "components/look/ring.tsx",
  "components/meetings",
  "components/minutes",
  "components/phases/phase-chip.tsx",
  "components/plan",
  "components/portfolio",
  "components/projects/answer-buttons.tsx",
  "components/projects/calendar-decision.tsx",
  "components/projects/calendar-editor.tsx",
  "components/projects/calendar-table.tsx",
  "components/projects/people-dialogs.tsx",
  "components/projects/project-form.tsx",
  "components/projects/reason-field.tsx",
  "components/projects/replacement-dialogs.tsx",
  "components/projects/route-answer.tsx",
  "components/projects/route-summary.tsx",
  "components/projects/state-chip.tsx",
  "components/projects/supervisor-card.tsx",
  "components/projects/team-cells.tsx",
  "components/projects/text-field.tsx",
  "components/projects/tick-tiles.tsx",
  "components/standards",
  "components/supervisors",
  "components/table-line.tsx",
  "components/teams",
  "components/test-plan",
  "components/thesis",
  "components/tools",
  "components/vouchers",
  "components/welcome-form.tsx",
  "components/work",
  "components/workspace-form.tsx",
  "components/workspace-name-field.tsx",
  "components/your-projects.tsx",
]

export const isUnder = (file: string, place: string) =>
  file === place || file.startsWith(`${place}/`)

export const isLeftOut = (file: string) =>
  [...Object.keys(DIFFERS), ...NOT_YET].some((place) => isUnder(file, place))
