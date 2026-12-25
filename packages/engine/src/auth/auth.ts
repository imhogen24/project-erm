import { randomUUID } from "node:crypto"

import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { eq } from "drizzle-orm"

import type { Database } from "../db"
import {
  accessLog,
  accounts,
  people,
  sessions,
  verifications,
  type AccessAction,
} from "../db/schema"
import type { EmailLogRow } from "../email/send"
import { personName, type NameRules } from "../fields/person-name"

// The requests where a person ends a session on purpose. A session that ran out
// is cleaned up by other requests and writes nothing.
const SESSION_ENDING_PATHS = new Set([
  "/sign-out",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
])

// The email with the link that confirms an address, for the app to send in its
// own words.
export type ConfirmEmail = {
  to: string
  name: string
  link: string
  // The email's key in the email log.
  key: string
}

export type AuthConfig = {
  secret: string
  baseURL: string
  // How long a name may be at sign-up. Left out, any name is taken as it is.
  nameRules?: NameRules
  // Sends the message and returns its line in the email log.
  sendConfirmEmail: (
    email: ConfirmEmail
  ) => Promise<Pick<EmailLogRow, "status">>
  // Keeps a task running after the answer has gone, such as with Next's after().
  // With it, signing up answers before the confirm email is sent, so the time
  // it takes does not tell whether the email already has an account. Left out,
  // signing up waits for the send. Asking for the link again always waits, so
  // it can say the link was not sent.
  runAfterAnswer?: (task: Promise<unknown>) => void
  // What the app does once a person's email is confirmed.
  afterEmailConfirmed?: (personId: string) => Promise<void>
}

// The same as an invite's.
const MIN_PASSWORD_LENGTH = 8

// Signing up, in or out belongs to no project, so the line has no project or
// roles.
// The person is both the actor and the subject.
async function logSession(
  database: Database,
  action: AccessAction,
  personId: string
) {
  const [person] = await database
    .select({ email: people.email })
    .from(people)
    .where(eq(people.id, personId))

  await database.insert(accessLog).values({
    actorId: personId,
    action,
    personId,
    email: person!.email.toLowerCase(),
  })
}

// Refuses a sign-up whose name breaks the app's rules, and trims the others.
// It runs before the email is looked up, so the answer never tells whether the
// email has an account.
function checkSignUpName(rules: NameRules) {
  return createAuthMiddleware(async (context) => {
    if (context.path !== "/sign-up/email") {
      return undefined
    }

    const name = personName(rules).safeParse(context.body?.name)

    if (!name.success) {
      throw new APIError("BAD_REQUEST", {
        message: name.error.issues[0]?.message,
      })
    }

    return { context: { body: { ...context.body, name: name.data } } }
  })
}

// Sign-up, sign-in and sessions, the same for every app. Better-Auth's "user"
// is the `people` table, so there is no second user table.
export function createAuth(database: Database, config: AuthConfig) {
  return betterAuth({
    secret: config.secret,
    baseURL: config.baseURL,
    database: drizzleAdapter(database, {
      provider: "pg",
      schema: {
        user: people,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    hooks: config.nameRules && { before: checkSignUpName(config.nameRules) },
    session: { fields: { userId: "personId" } },
    account: { fields: { userId: "personId" } },
    // Sign-up makes client accounts only. Staff come by invite, which writes
    // the person directly, so the type below is never "staff" from here.
    user: {
      additionalFields: {
        accountType: {
          type: "string",
          fieldName: "accountType",
          input: false,
          defaultValue: "client",
        },
      },
    },
    // Nobody signs in before confirming their email. Invites and the seed
    // confirm it when they make the person.
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      // Awaited, or kept running by the app's runAfterAnswer, so the email is
      // sent before a serverless request ends. Each ask is its own email: two links made in the same second are the same
      // token, so the key is new each time and never holds the token.
      // A failed send throws, so the page that asked says the link was not
      // sent. Sign-up itself still succeeds; the person asks again.
      sendVerificationEmail: async ({ user, url }) => {
        const sent = await config.sendConfirmEmail({
          to: user.email,
          name: user.name,
          link: url,
          key: `verify_email:${user.id}:${randomUUID()}`,
        })

        if (sent.status === "failed") {
          throw new Error("The confirm-email link was not sent")
        }
      },
      afterEmailVerification: async (user) => {
        await config.afterEmailConfirmed?.(user.id)
      },
    },
    advanced: {
      database: { generateId: "uuid" },
      backgroundTasks: config.runAfterAnswer && {
        handler: config.runAfterAnswer,
      },
    },
    // A throw in a "before" hook stops the change, so nobody signs in or out
    // without a log line.
    databaseHooks: {
      // Only sign-up makes a person through Better-Auth, so every new user
      // here is a sign-up. A duplicate email makes no user and logs nothing.
      user: {
        create: {
          after: async (user) => {
            await logSession(database, "signed_up", user.id)
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            await logSession(database, "signed_in", session.userId)
          },
        },
        delete: {
          before: async (session, context) => {
            if (context?.path && SESSION_ENDING_PATHS.has(context.path)) {
              await logSession(database, "signed_out", session.userId)
            }
          },
        },
      },
    },
  })
}

export type Auth = ReturnType<typeof createAuth>
