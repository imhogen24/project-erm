import { and, eq, inArray, isNull } from "drizzle-orm"

import {
  clientRoles,
  getApp,
  isClientRole,
  shownToolId,
} from "../app/app-definition"
import type { Transaction } from "../db"
import {
  notifications,
  people,
  personCompanyRoles,
  personProjectRoles,
  projects,
} from "../db/schema"
import {
  accessRow,
  writingRoles,
  type Access,
} from "../permissions/permissions"
import { everyProjectRoles, roleAllows } from "../permissions/permissions"
import type { AppRole } from "../register"
import { getTool } from "../tools/registry"
import type { OpenTool } from "../workflow/workflow"

import { notify, type Written } from "./notifications"

// An email that goes with a notification. It is sent only once the
// transaction that wrote the notification has committed, and its key is the
// notification's ID, so a retry sends it once.
export type PendingEmail =
  | {
      kind: "assigned"
      key: string
      to: string
      projectId: string
      path: string
      projectName: string
    }
  | {
      kind: "approval_needed"
      key: string
      to: string
      projectId: string
      recordId: string
      path: string
      recordTitle: string
    }
  | {
      kind: "signature_needed"
      key: string
      to: string
      projectId: string
      recordId: string
      path: string
      recordTitle: string
      signature: string
    }
  | {
      kind: "sent_back"
      key: string
      to: string
      projectId: string
      recordId: string
      path: string
      recordTitle: string
      reason: string
    }
  | {
      kind: "form_waiting"
      key: string
      to: string
      projectId: string
      path: string
      recordTitle: string
      projectName: string
    }
  | {
      kind: "lock_announced" | "submit_announced" | "row_announced"
      key: string
      to: string
      projectId: string
      recordId: string
      path: string
      recordTitle: string
      message: string
    }

type RecordRef = { id: string; projectId: string; toolId: string }

type Reader = Pick<Transaction, "select" | "selectDistinct">

export function projectPath(projectId: string): string {
  return `/projects/${projectId}`
}

export function toolPath(projectId: string, toolId: string): string {
  return `${projectPath(projectId)}/tools/${toolId}`
}

function toolName(toolId: string): string {
  return getTool(toolId)?.name ?? toolId
}

// A person is never notified about their own action.
function others(actor: string, personIds: readonly string[]): string[] {
  return personIds.filter((personId) => personId !== actor)
}

export async function projectName(
  transaction: Reader,
  projectId: string
): Promise<string> {
  const [project] = await transaction
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  return project!.name
}

// The people assigned to any of these roles on the project, and those
// holding one company-wide that counts on every project (IT/Admin, MKT), as
// for access. Any other company-wide role is a qualification, not an
// assignment, so it is never counted.
export async function holdersOf(
  transaction: Reader,
  projectId: string,
  roles: readonly AppRole[]
): Promise<string[]> {
  if (roles.length === 0) {
    return []
  }

  const companyWide = roles.filter((role) =>
    everyProjectRoles().some((each) => each === role)
  )

  const [onProject, everywhere] = await Promise.all([
    transaction
      .selectDistinct({ personId: personProjectRoles.personId })
      .from(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, projectId),
          inArray(personProjectRoles.role, roles)
        )
      ),
    companyWide.length === 0
      ? []
      : transaction
          .selectDistinct({ personId: personCompanyRoles.personId })
          .from(personCompanyRoles)
          .where(inArray(personCompanyRoles.role, companyWide)),
  ])

  return [...new Set([...onProject, ...everywhere].map((row) => row.personId))]
}

// Leaves out anyone assigned the app's client role on the project: client
// notifications are their own.
async function withoutClients(
  transaction: Reader,
  projectId: string,
  personIds: readonly string[]
): Promise<string[]> {
  const clients = await holdersOf(transaction, projectId, clientRoles())

  return personIds.filter((personId) => !clients.includes(personId))
}

async function addressesOf(
  transaction: Reader,
  written: readonly Written[]
): Promise<Map<string, string>> {
  if (written.length === 0) {
    return new Map()
  }

  const rows = await transaction
    .select({ id: people.id, email: people.email })
    .from(people)
    .where(
      inArray(
        people.id,
        written.map((row) => row.personId)
      )
    )

  return new Map(rows.map((row) => [row.id, row.email]))
}

// The person given a role on a project, unless they gave it to themselves.
export async function notifyAssigned(
  transaction: Transaction,
  actor: string,
  assignment: { projectId: string; personId: string; role: AppRole }
): Promise<PendingEmail[]> {
  const name = await projectName(transaction, assignment.projectId)
  const path = projectPath(assignment.projectId)

  const written = await notify(transaction, {
    personIds: others(actor, [assignment.personId]),
    kind: "assigned",
    title: `You were assigned as ${assignment.role} on ${name}`,
    projectId: assignment.projectId,
    path,
  })

  const addresses = await addressesOf(transaction, written)

  return written.map((row) => ({
    kind: "assigned",
    key: row.id,
    to: addresses.get(row.personId)!,
    projectId: assignment.projectId,
    path,
    projectName: name,
  }))
}

// Whoever may approve the tool, when a record is submitted: the people assigned
// to its approving role in the permissions matrix, the same rule approving
// checks. That is the PM for most tools, and the HE, FO or LE for some. Nobody
// assigned to that role, or a tool with none, notifies nobody.
export async function notifyApprovalNeeded(
  transaction: Transaction,
  actor: string,
  record: RecordRef
): Promise<PendingEmail[]> {
  // A tool that names its approvers, such as D6.5.4's HE, tells only
  // them, though the matrix gives other roles RA too.
  const only = getTool(record.toolId)?.approvers

  const approvers = await holdersOf(
    transaction,
    record.projectId,
    rolesWith(record.toolId, "RA").filter(
      (role) => !only || only.includes(role)
    )
  )

  const name = await projectName(transaction, record.projectId)
  const path = toolPath(record.projectId, record.toolId)

  const written = await notify(transaction, {
    personIds: others(actor, approvers),
    kind: "approval_needed",
    title: `${shownToolId(record.toolId)} is waiting for your approval`,
    text: `${toolName(record.toolId)} on ${name}`,
    projectId: record.projectId,
    recordId: record.id,
    path,
  })

  const addresses = await addressesOf(transaction, written)

  return written.map((row) => ({
    kind: "approval_needed",
    key: row.id,
    to: addresses.get(row.personId)!,
    projectId: record.projectId,
    recordId: record.id,
    path,
    recordTitle: `${shownToolId(record.toolId)} ${toolName(record.toolId)}`,
  }))
}

// Marks read every "waiting for your approval" notification of the record that
// is still unread, once there is nothing left to approve, such as when its
// writer withdraws it. A notification is never deleted, only marked read.
export async function clearApprovalNeeded(
  transaction: Transaction,
  recordId: string
): Promise<void> {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.recordId, recordId),
        eq(notifications.kind, "approval_needed"),
        isNull(notifications.readAt)
      )
    )
}

// Whoever may sign one of the record's signatures, such as the client on
// T3.D2.2a once the PM has approved it, or the FO on a negotiated D2.10. The
// client is told too: it is their own signature. The emails to send once the
// transaction commits come back; a caller that only tells the dashboard
// leaves them.
export async function notifySignatureNeeded(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  signature: { label: string; signedBy: readonly AppRole[] }
): Promise<PendingEmail[]> {
  const signers = await holdersOf(
    transaction,
    record.projectId,
    signature.signedBy
  )

  const name = await projectName(transaction, record.projectId)

  const path = toolPath(record.projectId, record.toolId)

  const written = await notify(transaction, {
    personIds: others(actor, signers),
    kind: "signature_needed",
    title: `${shownToolId(record.toolId)} is waiting for your signature`,
    text: `${signature.label} on ${toolName(record.toolId)}, ${name}`,
    projectId: record.projectId,
    recordId: record.id,
    path,
  })

  const addresses = await addressesOf(transaction, written)

  return written.map((row) => ({
    kind: "signature_needed",
    key: row.id,
    to: addresses.get(row.personId)!,
    projectId: record.projectId,
    recordId: record.id,
    path,
    recordTitle: `${shownToolId(record.toolId)} ${toolName(record.toolId)} on ${name}`,
    signature: signature.label,
  }))
}

// Each person a row picks to sign it, such as each technician named on a
// submitted D8.3, told in the app and by email which row waits for their
// signature, linking to the record. A pick is matched by name among the
// project's people who may read the tool, and nobody is told of their own
// action. The emails to send once the transaction commits come back.
export async function notifyRowSignaturesNeeded(
  transaction: Transaction,
  actor: string,
  record: RecordRef & { cycle: number },
  rows: readonly { signer: string; label: string }[]
): Promise<PendingEmail[]> {
  const names = [...new Set(rows.map((row) => row.signer))].filter(
    (signer) => signer !== ""
  )

  if (names.length === 0) {
    return []
  }

  const onProject = await transaction
    .select({
      id: people.id,
      name: people.name,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        eq(personProjectRoles.projectId, record.projectId),
        inArray(people.name, names)
      )
    )

  const readers = onProject.filter((person) =>
    roleAllows([person.role], record.toolId, "read")
  )

  const name = await projectName(transaction, record.projectId)

  const path = getTool(record.toolId)?.manyRecords
    ? `${toolPath(record.projectId, record.toolId)}?cycle=${record.cycle}`
    : toolPath(record.projectId, record.toolId)

  const emails: PendingEmail[] = []

  for (const row of rows) {
    const personIds = others(actor, [
      ...new Set(
        readers
          .filter((person) => person.name === row.signer)
          .map((person) => person.id)
      ),
    ])

    if (personIds.length === 0) {
      continue
    }

    const written = await notify(transaction, {
      personIds,
      kind: "signature_needed",
      title: `${shownToolId(record.toolId)} is waiting for your signature`,
      text: `${row.label} on ${toolName(record.toolId)}, ${name}`,
      projectId: record.projectId,
      recordId: record.id,
      path,
    })

    const addresses = await addressesOf(transaction, written)

    emails.push(
      ...written.map((each) => ({
        kind: "signature_needed" as const,
        key: each.id,
        to: addresses.get(each.personId)!,
        projectId: record.projectId,
        recordId: record.id,
        path,
        recordTitle: `${shownToolId(record.toolId)} ${toolName(record.toolId)} on ${name}`,
        signature: row.label,
      }))
    )
  }

  return emails
}

// Marks read one person's unread "waiting for your signature" notifications
// of the record, once they gave it, such as a technician's own row of D8.3,
// while the others still wait for theirs.
export async function clearSignatureNeededFor(
  transaction: Transaction,
  recordId: string,
  personId: string
): Promise<void> {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.recordId, recordId),
        eq(notifications.personId, personId),
        eq(notifications.kind, "signature_needed"),
        isNull(notifications.readAt)
      )
    )
}

// Marks read the record's unread "waiting for your signature" notifications,
// once the signature they asked for is given or the record goes back.
export async function clearSignatureNeeded(
  transaction: Transaction,
  recordId: string
): Promise<void> {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.recordId, recordId),
        eq(notifications.kind, "signature_needed"),
        isNull(notifications.readAt)
      )
    )
}

// Whoever submitted the record, told that the approver sent it back and why.
// Dashboard only: the reason is on the record when they open it.
export async function notifySentBack(
  transaction: Transaction,
  actor: string,
  record: RecordRef & { submittedBy: string | null },
  reason: string
): Promise<void> {
  if (!record.submittedBy) {
    return
  }

  const name = await projectName(transaction, record.projectId)

  await notify(transaction, {
    personIds: others(actor, [record.submittedBy]),
    kind: "sent_back",
    title: `${shownToolId(record.toolId)} was sent back to you`,
    text: `${toolName(record.toolId)} on ${name}: ${reason}`,
    projectId: record.projectId,
    recordId: record.id,
    path: toolPath(record.projectId, record.toolId),
  })
}

// The people holding these roles on the project, when a review sent work
// back and they asked to hear of it, such as the HE and PM when D2.9
// deadlocks and D2.8 opens again, or the PM when the client sends D11.3
// back. In the app and by email. `besides` is someone told already, such as
// whoever submitted the record.
export async function notifyRolesSentBack(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  told: readonly AppRole[],
  reason: string,
  besides?: string | null
): Promise<PendingEmail[]> {
  const holders = await holdersOf(
    transaction,
    record.projectId,
    told.filter((role) => !isClientRole(role))
  )

  const name = await projectName(transaction, record.projectId)
  const path = toolPath(record.projectId, record.toolId)

  const written = await notify(transaction, {
    personIds: others(actor, holders).filter((person) => person !== besides),
    kind: "sent_back",
    title: `${shownToolId(record.toolId)} is open again`,
    text: `${toolName(record.toolId)} on ${name}: ${reason}`,
    projectId: record.projectId,
    recordId: record.id,
    path,
  })

  const addresses = await addressesOf(transaction, written)

  return written.map((row) => ({
    kind: "sent_back",
    key: row.id,
    to: addresses.get(row.personId)!,
    projectId: record.projectId,
    recordId: record.id,
    path,
    recordTitle: `${shownToolId(record.toolId)} ${toolName(record.toolId)} on ${name}`,
    reason,
  }))
}

// The people holding these roles on the project, told what a record says
// once it locks, such as D3.10's next phase may start. In the app and by
// email.
export async function notifyLockAnnounced(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  told: readonly AppRole[],
  message: string
): Promise<PendingEmail[]> {
  return announce(transaction, actor, record, told, {
    kind: "lock_announced",
    title: `${shownToolId(record.toolId)} is approved`,
    message,
  })
}

// The same, told as the record is submitted, such as the PM told of the
// breakdown that held up D8.1's shift.
export async function notifySubmitAnnounced(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  told: readonly AppRole[],
  message: string
): Promise<PendingEmail[]> {
  return announce(transaction, actor, record, told, {
    kind: "submit_announced",
    title: `${shownToolId(record.toolId)} was submitted`,
    message,
  })
}

// The same, told as a draft is saved with a row they must hear of, such as
// the PM and the QA told of D11.2's point that arrived damaged.
export async function notifyRowAnnounced(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  told: readonly AppRole[],
  message: string,
  title = `${shownToolId(record.toolId)} reports a problem`
): Promise<PendingEmail[]> {
  return announce(transaction, actor, record, told, {
    kind: "row_announced",
    title,
    message,
  })
}

async function announce(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  told: readonly AppRole[],
  {
    kind,
    title,
    message,
  }: {
    kind: "lock_announced" | "submit_announced" | "row_announced"
    title: string
    message: string
  }
): Promise<PendingEmail[]> {
  // The client is told only where the tool names them and they read it,
  // such as D11.1's machine on its way: what the team is told, such as
  // D2.9's outcome, is otherwise not for them.
  const holders = await holdersOf(
    transaction,
    record.projectId,
    told.filter(
      (role) => !isClientRole(role) || roleAllows([role], record.toolId, "read")
    )
  )

  const name = await projectName(transaction, record.projectId)
  const path = toolPath(record.projectId, record.toolId)

  const written = await notify(transaction, {
    personIds: others(actor, holders),
    kind,
    title,
    text: `${toolName(record.toolId)} on ${name}: ${message}`,
    projectId: record.projectId,
    recordId: record.id,
    path,
  })

  const addresses = await addressesOf(transaction, written)

  return written.map((row) => ({
    kind,
    key: row.id,
    to: addresses.get(row.personId)!,
    projectId: record.projectId,
    recordId: record.id,
    path,
    recordTitle: `${shownToolId(record.toolId)} ${toolName(record.toolId)} on ${name}`,
    message,
  }))
}

// A record the app raised for someone to complete, such as each D9.5 NCR a
// failed inspection run raises, told in the app to the roles that write
// the tool.
export async function notifyRaised(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  message: string,
  title = `${shownToolId(record.toolId)} was raised`
): Promise<void> {
  const writers = await holdersOf(
    transaction,
    record.projectId,
    writingRoles(record.toolId).filter((role) => !isClientRole(role))
  )

  const name = await projectName(transaction, record.projectId)

  await notify(transaction, {
    personIds: others(actor, writers),
    kind: "tool_open",
    title,
    text: `${toolName(record.toolId)} on ${name}: ${message}`,
    projectId: record.projectId,
    recordId: record.id,
    path: toolPath(record.projectId, record.toolId),
  })
}

// Where a comment sits on its tool's page.
export function commentPath(record: RecordRef, commentId: string): string {
  return `${toolPath(record.projectId, record.toolId)}#comment-${commentId}`
}

// A comment's first line, short enough for a notification.
function excerpt(body: string): string {
  const line = body.split("\n")[0]!.trim()

  return line.length > 120 ? `${line.slice(0, 117)}...` : line
}

// A comment as those told of it read it.
type ToldComment = {
  record: RecordRef
  // What the row it is about is called, for one about a single row.
  row?: string
  commentId: string
  body: string
}

const LONGEST_ROW_NAME = 40

// What a comment is on, such as "P1.6" or "P1.6, DS-014".
function commentedOn({ record, row }: ToldComment): string {
  const tool = shownToolId(record.toolId)
  const letters = [...(row ?? "")]

  if (letters.length === 0) {
    return tool
  }

  return letters.length > LONGEST_ROW_NAME
    ? `${tool}, ${letters.slice(0, LONGEST_ROW_NAME).join("").trimEnd()}…`
    : `${tool}, ${letters.join("")}`
}

async function notifyOfComment(
  transaction: Transaction,
  told: ToldComment,
  {
    personIds,
    kind,
    title,
  }: {
    personIds: string[]
    kind: "commented" | "comment_replied" | "mentioned"
    title: string
  }
): Promise<void> {
  const { record, commentId, body } = told
  const name = await projectName(transaction, record.projectId)

  await notify(transaction, {
    personIds,
    kind,
    title: `${title} ${commentedOn(told)}`,
    text: `${toolName(record.toolId)} on ${name}: ${excerpt(body)}`,
    projectId: record.projectId,
    recordId: record.id,
    path: commentPath(record, commentId),
  })
}

// The people who write and approve the tool, told of a new comment on it,
// by the same rules that let them write and approve, but for those told already
// (`besides`). Dashboard only.
export async function notifyCommented(
  transaction: Transaction,
  actor: string,
  told: ToldComment,
  besides: readonly string[] = []
): Promise<void> {
  const { projectId, toolId } = told.record

  // The Client role is left out, but someone who also holds a team role
  // still hears through it.
  const team = await holdersOf(
    transaction,
    projectId,
    getApp().roles.filter(
      (role) =>
        !isClientRole(role) &&
        (roleAllows([role], toolId, "write") ||
          roleAllows([role], toolId, "approve"))
    )
  )

  await notifyOfComment(transaction, told, {
    personIds: others(actor, team).filter(
      (personId) => !besides.includes(personId)
    ),
    kind: "commented",
    title: "New comment on",
  })
}

// Whoever wrote the comment being answered, told of the reply, unless they were
// told already (`besides`). Dashboard only.
export async function notifyReplied(
  transaction: Transaction,
  actor: string,
  told: ToldComment,
  answered: string,
  besides: readonly string[] = []
): Promise<void> {
  await notifyOfComment(transaction, told, {
    personIds: others(actor, [answered]).filter(
      (personId) => !besides.includes(personId)
    ),
    kind: "comment_replied",
    title: "New reply on",
  })
}

// Whoever a comment or a reply mentions. Dashboard only.
export async function notifyMentioned(
  transaction: Transaction,
  actor: string,
  told: ToldComment,
  mentioned: readonly string[]
): Promise<void> {
  if (mentioned.length === 0) {
    return
  }

  const [writer] = await transaction
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, actor))

  await notifyOfComment(transaction, told, {
    personIds: others(actor, mentioned),
    kind: "mentioned",
    title: `${writer!.name} mentioned you on`,
  })
}

// The roles with this access to the tool in the permissions matrix: "RW"
// writes it and "RA" approves it. The Client is left out: client
// notifications are their own.
function rolesWith(toolId: string, access: Access): AppRole[] {
  const row = accessRow(toolId)

  return getApp().roles.filter(
    (role) => !isClientRole(role) && row?.[role] === access
  )
}

// Everyone who writes a tool that a lock has just opened, one notification per
// tool. A tool that was already open before the lock is not named again. The
// client is told only of a tool that `tellsClientOnOpen`, such as D6.4, in
// the app and by email; the emails to send once the transaction commits
// come back.
export async function notifyToolsOpened(
  transaction: Transaction,
  actor: string,
  projectId: string,
  before: readonly OpenTool[],
  after: readonly OpenTool[]
): Promise<PendingEmail[]> {
  const opened = after.filter(
    (tool) =>
      !before.some(
        (open) => open.toolId === tool.toolId && open.cycle === tool.cycle
      )
  )

  if (opened.length === 0) {
    return []
  }

  const name = await projectName(transaction, projectId)
  const emails: PendingEmail[] = []

  for (const tool of opened) {
    const writes = writingRoles(tool.toolId)

    const writers = await holdersOf(
      transaction,
      projectId,
      writes.filter((role) => !isClientRole(role))
    )

    const path = toolPath(projectId, tool.toolId)

    await notify(transaction, {
      personIds: others(actor, writers),
      kind: "tool_open",
      title: `${tool.toolId} is open`,
      text: `${toolName(tool.toolId)} on ${name} can be started`,
      projectId,
      path,
    })

    if (
      !getTool(tool.toolId)?.tellsClientOnOpen ||
      !writes.some(isClientRole)
    ) {
      continue
    }

    const clients = await holdersOf(transaction, projectId, clientRoles())

    const written = await notify(transaction, {
      personIds: others(actor, clients),
      kind: "tool_open",
      title: `${tool.toolId} is waiting for you`,
      text: `${toolName(tool.toolId)} on ${name} is ready to fill in`,
      projectId,
      path,
    })

    const addresses = await addressesOf(transaction, written)

    emails.push(
      ...written.map((row) => ({
        kind: "form_waiting" as const,
        key: row.id,
        to: addresses.get(row.personId)!,
        projectId,
        path,
        recordTitle: `${tool.toolId} ${toolName(tool.toolId)} on ${name}`,
        projectName: name,
      }))
    )
  }

  return emails
}

// The people who write a review, when the work it sent back has been revised
// and locked again, so the review is open to them once more.
export async function notifyReviewAgain(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  reason: string
): Promise<void> {
  const writers = await holdersOf(
    transaction,
    record.projectId,
    writingRoles(record.toolId).filter((role) => !isClientRole(role))
  )

  await notify(transaction, {
    personIds: others(actor, writers),
    kind: "tool_open",
    title: `${shownToolId(record.toolId)} is open again`,
    text: `${toolName(record.toolId)} on ${await projectName(transaction, record.projectId)}: ${reason}`,
    projectId: record.projectId,
    recordId: record.id,
    path: toolPath(record.projectId, record.toolId),
  })
}

// The project's change deciders (the app's `changeDeciders`, such as the
// ERM's PM), when a writer asks to reopen a locked record.
export async function notifyChangeWaiting(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  reason: string
): Promise<void> {
  const deciders = await holdersOf(
    transaction,
    record.projectId,
    getApp().access.changeDeciders
  )

  await notify(transaction, {
    personIds: others(actor, deciders),
    kind: "change_waiting",
    title: `A change to ${shownToolId(record.toolId)} is waiting for your decision`,
    text: reason,
    projectId: record.projectId,
    recordId: record.id,
    path: toolPath(record.projectId, record.toolId),
  })
}

// The person who asked for a change, once it is decided, unless they hold the
// client role, who may ask for a change to a tool they write. A rejection carries
// its reason.
export async function notifyChangeDecided(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  requestedBy: string,
  outcome: "approved" | "rejected",
  rejection?: string
): Promise<void> {
  await notify(transaction, {
    personIds: await withoutClients(
      transaction,
      record.projectId,
      others(actor, [requestedBy])
    ),
    kind: "change_decided",
    title: `Your change to ${shownToolId(record.toolId)} was ${outcome}`,
    text: rejection,
    projectId: record.projectId,
    recordId: record.id,
    path: toolPath(record.projectId, record.toolId),
  })
}
