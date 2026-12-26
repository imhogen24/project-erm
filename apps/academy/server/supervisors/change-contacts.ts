import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { notify } from "@imhogen/engine/notifications/notifications"
import { and, eq, isNull, sql } from "drizzle-orm"

import { people, supervisorContacts, supervisorLog } from "@/db/schema"
import type { ContactPosition } from "@/db/supervisor-lists"
import { inboxOf } from "@/lib/email-address"
import { contactFields, type ContactFields } from "@/lib/group-fields"
import { groupFullName, positionsOf } from "@/lib/groups"
import {
  addedAsContact,
  addedAsContactTitle,
} from "@/server/email/templates/added-as-contact"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import type { Group } from "./groups-of"
import { isStudent } from "./is-student"
import { requireStaff } from "./read-groups"
import { accountWith, lockGroup } from "./request-rows"
import { rerouteRequests } from "./reroute-requests"
import {
  addsThemselves,
  alreadyContact,
  groupNotFound,
  studentContact,
} from "./supervisor-errors"
import {
  linkTo,
  sendSupervisorEmails,
  SUPERVISORS_PATH,
  type SupervisorEmail,
} from "./tell"

const SIGN_UP_PATH = "/sign-up"

type Contact = typeof supervisorContacts.$inferSelect

// Holds the account with this email until the change is saved. Setting up an
// account holds it too, so nobody becomes a student at the very moment they
// become a department's contact.
async function holdAccount(transaction: Transaction, email: string) {
  await transaction
    .select({ id: people.id })
    .from(people)
    .where(sql`lower(${people.email}) = ${email}`)
    .for("no key update")
}

// Tells a new contact what they now confirm supervisors for: in the bell when
// they have an account, and by an email in any case. The email's link never
// signs anyone in.
async function tellContact(
  transaction: Transaction,
  group: Group,
  contact: Contact
): Promise<SupervisorEmail> {
  const personId = await accountWith(transaction, contact.email)
  const name = groupFullName(group)

  await notify(transaction, {
    personIds: personId ? [personId] : [],
    kind: "added_as_contact",
    title: addedAsContactTitle(name),
    path: SUPERVISORS_PATH,
  })

  return {
    to: contact.email,
    kind: "added_as_contact",
    key: `contact-${contact.id}-added`,
    write: () =>
      addedAsContact({
        name: contact.name,
        group: name,
        hasAccount: personId !== undefined,
        link: linkTo(personId ? SUPERVISORS_PATH : SIGN_UP_PATH),
      }),
  }
}

const logged = ({ id, name, email, position, howChecked }: Contact) => ({
  id,
  name,
  email,
  position,
  howChecked,
})

// Adds a contact IMHOGEN's staff have checked, with its log line, and tells
// them. The group's waiting requests are routed again. Only staff may, and
// never for themselves.
export async function addContact({
  ctx,
  input: { groupId, ...input },
}: {
  ctx: ActionContext
  input: ContactFields & { groupId: string }
}): Promise<void> {
  const { database, actor } = ctx

  await requireStaff(database, actor)

  const emails = await database.transaction(async (transaction) => {
    const group = isUuid(groupId)
      ? await lockGroup(transaction, groupId)
      : undefined

    if (!group) {
      throw groupNotFound()
    }

    const positions: readonly ContactPosition[] = positionsOf[group.kind]

    const parsed = contactFields
      .refine(({ position }) => positions.includes(position), {
        path: ["position"],
        message: "Choose their position.",
      })
      .safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { email } = parsed.data

    const [self] = await transaction
      .select({ email: people.email })
      .from(people)
      .where(eq(people.id, actor))

    if (inboxOf(self!.email) === inboxOf(email)) {
      throw addsThemselves()
    }

    await holdAccount(transaction, email)

    if (
      group.kind === "department" &&
      (await isStudent(transaction, { email }))
    ) {
      throw studentContact()
    }

    const [added] = await transaction
      .insert(supervisorContacts)
      .values({ ...parsed.data, groupId, addedBy: actor })
      .onConflictDoNothing()
      .returning()

    if (!added) {
      throw alreadyContact()
    }

    await transaction.insert(supervisorLog).values({
      groupId,
      actorId: actor,
      action: "contact_added",
      personId: await accountWith(transaction, email),
      newValue: logged(added),
    })

    return [
      await tellContact(transaction, group, added),
      ...(await rerouteRequests({
        ctx: { transaction, actor },
        input: { groupId },
      })),
    ]
  })

  await sendSupervisorEmails(ctx, emails)
}

// Removes a contact, with its log line, and routes the group's waiting requests
// again. What they decided stays. Removed already, by someone else a moment
// ago, nothing happens. Only IMHOGEN's staff may.
export async function removeContact({
  ctx,
  input: { contactId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { contactId: string }
  now?: Date
}): Promise<void> {
  const { database, actor } = ctx

  await requireStaff(database, actor)

  const emails = await database.transaction(async (transaction) => {
    const [contact] = isUuid(contactId)
      ? await transaction
          .select({ groupId: supervisorContacts.groupId })
          .from(supervisorContacts)
          .where(eq(supervisorContacts.id, contactId))
      : []

    if (!contact) {
      throw groupNotFound()
    }

    const { groupId } = contact

    await lockGroup(transaction, groupId)

    const [removed] = await transaction
      .update(supervisorContacts)
      .set({ removedBy: actor, removedAt: now })
      .where(
        and(
          eq(supervisorContacts.id, contactId),
          isNull(supervisorContacts.removedAt)
        )
      )
      .returning()

    if (!removed) {
      return []
    }

    await transaction.insert(supervisorLog).values({
      groupId,
      actorId: actor,
      action: "contact_removed",
      personId: await accountWith(transaction, removed.email),
      oldValue: logged(removed),
      createdAt: now,
    })

    return rerouteRequests({
      ctx: { transaction, actor },
      input: { groupId },
      now,
    })
  })

  await sendSupervisorEmails(ctx, emails)
}
