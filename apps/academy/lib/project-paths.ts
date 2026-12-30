import type { Workbook } from "@/db/workbook-list"
import { isChapter } from "@/lib/thesis"
import { shownToolId } from "@/lib/tool-id"
import { workspacePath } from "@/lib/workspace-path"

// The addresses of a project's pages. They are not under a workspace, because a
// supervisor and an observer are not in the team's.
export const PROJECTS_PATH = "/projects"

export const DEMO_PROJECT_ID = "demo"

export const DEMO_PATH = "/demo"

export const INVITATIONS_PATH = "/invitations"

// Projects shared with an outside client, and one of them.
export const SHARED_PATH = "/shared"

export const SHARED_API_PREFIX = "/api/shared/"

export const sharedProjectPath = (projectId: string) =>
  `${SHARED_PATH}/${projectId}`

export const sharedPhasePath = (projectId: string, workbook: Workbook) =>
  `${sharedProjectPath(projectId)}/phases/${workbook}`

export const sharedToolPath = (projectId: string, toolId: string) =>
  `${sharedProjectPath(projectId)}/tools/${toolId}`

// Start of the client file address; AcademyRecordApp appends `/<toolId>?ref=…`.
export const sharedFilesBase = (projectId: string) =>
  `${SHARED_API_PREFIX}${projectId}/files`

export const sharedScreenPdfPath = (projectId: string, toolId: string) =>
  `${SHARED_API_PREFIX}${projectId}/tools/${encodeURIComponent(toolId)}/pdf`

export const sharedThesisPdfPath = (projectId: string) =>
  `${SHARED_API_PREFIX}${projectId}/thesis/pdf`

export const projectPath = (projectId: string) =>
  projectId === DEMO_PROJECT_ID ? DEMO_PATH : `${PROJECTS_PATH}/${projectId}`

// All its work, as a list and in two-week cycles.
export const workPath = (projectId: string) => `${projectPath(projectId)}/work`

export const formPath = (projectId: string) => `${projectPath(projectId)}/form`

export const teamPath = (projectId: string) => `${projectPath(projectId)}/team`

export const calendarPath = (projectId: string) =>
  `${projectPath(projectId)}/calendar`

export const meetingsPath = (projectId: string) =>
  `${projectPath(projectId)}/meetings`

export const meetingPath = (projectId: string, meetingId: string) =>
  `${meetingsPath(projectId)}/${meetingId}`

// The official emails of a project, and one of them.
export const emailsPath = (projectId: string) =>
  `${projectPath(projectId)}/emails`

export const emailPath = (projectId: string, emailId: string) =>
  `${emailsPath(projectId)}/${emailId}`

// A stored PDF of an email that was sent (or tried), opened inline or saved with ?download=1.
export const emailFilePath = (
  emailId: string,
  place: number,
  download = false
) => `/api/emails/${emailId}/files/${place}${download ? "?download=1" : ""}`

export const limitsPath = (projectId: string) =>
  `${projectPath(projectId)}/limits`

// The results of its approved work that can start another project, and the form that
// starts one.
export const linkedPath = (projectId: string) =>
  `${projectPath(projectId)}/linked`

export const startLinkedPath = (projectId: string, resultId: string) =>
  `${linkedPath(projectId)}/${encodeURIComponent(resultId)}`

// What a finished machine sent back to the process project it was started from.
export const finishedMachinePath = (projectId: string, resultId: string) =>
  `${startLinkedPath(projectId, resultId)}/finished`

// What a team pays once to close its project. With a charge, the page says how that try to
// pay went.
export const closingFeePath = (projectId: string, reference?: string) =>
  `${projectPath(projectId)}/closing-fee${
    reference ? `?charge=${encodeURIComponent(reference)}` : ""
  }`

// Where a person comes back to from the payment page.
export const chargePath = (projectId: string, reference: string) =>
  `${closingFeePath(projectId)}/charges/${encodeURIComponent(reference)}`

// Stands in for the payment company's page where no key is set.
export const practicePaymentPath = (reference: string) =>
  `/practice-payment/${encodeURIComponent(reference)}`

// The same for a refund, for finance staff.
export const practiceRefundPath = (reference: string) =>
  `/practice-refund/${encodeURIComponent(reference)}`

// Where Paystack sends its messages. It needs no session (server/auth/protect.ts).
export const PAYMENT_MESSAGES_PATH = "/api/webhooks/payments"

// What a finished project may show to anyone, and who agreed to be named.
export const portfolioPath = (projectId: string) =>
  `${projectPath(projectId)}/portfolio`

// Everything under this address opens without signing in (server/auth/protect.ts).
export const PUBLIC_PORTFOLIOS = "/p/"

// The portfolio page itself, and one of its pictures.
export const publicPortfolioPath = (code: string) =>
  `${PUBLIC_PORTFOLIOS}${code}`

export const publicPicturePath = (code: string, pictureId: string) =>
  `${publicPortfolioPath(code)}/pictures/${pictureId}`

// The list of the chapters of its thesis.
export const thesisPath = (projectId: string) =>
  `${projectPath(projectId)}/thesis`

// The row of one point of defence feedback on that page.
export const feedbackRowId = (feedbackId: string) => `feedback-${feedbackId}`

export const feedbackPath = (projectId: string, feedbackId: string) =>
  `${thesisPath(projectId)}#${feedbackRowId(feedbackId)}`

// Where the thesis downloads as one PDF, or one chapter of it, such as "CH-04".
export const thesisPdfPath = (projectId: string, chapter?: string) =>
  `/api/projects/${projectId}/thesis/pdf${chapter === undefined ? "" : `?chapter=${chapter}`}`

// Where the slides for the defence download as one PDF.
export const slidesPdfPath = (projectId: string) =>
  `/api/projects/${projectId}/slides/pdf`

// The checks and the sign-off of one of its phases.
export const phasePath = (projectId: string, workbook: Workbook) =>
  `${projectPath(projectId)}/phases/${workbook}`

// Everything that is missing or looks unfinished in the phase, before it is submitted.
export const completenessPath = (projectId: string, workbook: Workbook) =>
  `${phasePath(projectId, workbook)}/completeness`

// The row of one mark in the boxes of its phase's page.
export const markRowId = (markId: string) => `mark-${markId}`

export const markPath = (
  projectId: string,
  { id, workbook }: { id: string; workbook: Workbook }
) => `${phasePath(projectId, workbook)}#${markRowId(id)}`

// An earlier version of a phase, as it was approved.
export const versionPath = (
  projectId: string,
  workbook: Workbook,
  version: number
) => `${phasePath(projectId, workbook)}/versions/${version}`

// Every phase that waits for a supervisor, from all their teams.
export const REVIEWS_PATH = "/reviews"

// Everything that waits for the person, from all their projects.
export const INBOX_PATH = "/inbox"

// A screen of one of its phases.
export const toolPath = (projectId: string, toolId: string) =>
  `${projectPath(projectId)}/tools/${toolId}`

// Where on a screen an answer stands, in one word for an address. `row` counts from 0.
export const answerPlace = ({
  field,
  row,
  column,
}: {
  field: string
  row?: number
  column?: string
}) => [field, row, column].filter((part) => part !== undefined).join(".")

// The same screen, opened at an answer that is missing there: marked, in view and with the
// focus. Without a place it is the screen from its top.
export const missingAnswerPath = (
  projectId: string,
  toolId: string,
  place: string | undefined
) =>
  place === undefined
    ? toolPath(projectId, toolId)
    : `${toolPath(projectId, toolId)}?${new URLSearchParams({ missing: place })}`

// The same screen as it was in an earlier version of its phase.
export const keptToolPath = (
  projectId: string,
  toolId: string,
  version: number
) => `${toolPath(projectId, toolId)}?version=${version}`

// One set of meeting minutes, in the panel over the project's page.
export const minutesPath = (projectId: string, minutesId: string) =>
  `${projectPath(projectId)}?minutes=${minutesId}`

export const minutesPdfPath = (minutesId: string) =>
  `/api/minutes/${minutesId}/pdf`

// Where a record downloads as a PDF, as it is now or in an earlier version of its
// phase.
export const recordPdfPath = (recordId: string, version?: number) =>
  `/api/records/${recordId}/pdf${version === undefined ? "" : `?version=${version}`}`

// Where its answers download as data, in the same way.
export const recordDataPath = (recordId: string, version?: number) =>
  `/api/records/${recordId}/data${version === undefined ? "" : `?version=${version}`}`

// The Excel file of a screen, also of an earlier version.
export const recordXlsxPath = (recordId: string, version?: number) =>
  `/api/records/${recordId}/xlsx${version === undefined ? "" : `?version=${version}`}`

// Where Export PDF of a screen leads, as it is now or in an earlier version of its
// phase. Its page and the command menu both ask here, so both give the same file. A
// chapter is given as it stands in the thesis, and an earlier version as any screen is.
export const screenPdfPath = ({
  projectId,
  toolId,
  recordId,
  version,
}: {
  projectId: string
  toolId: string
  recordId: string
  version?: number
}) =>
  isChapter(toolId) && version === undefined
    ? thesisPdfPath(projectId, shownToolId(toolId))
    : recordPdfPath(recordId, version)

export const newProjectPath = (workspaceId: string) =>
  `${workspacePath(workspaceId)}/projects/new`
