import { randomUUID } from "node:crypto"

import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
} from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
import { and, eq, isNotNull } from "drizzle-orm"
import type { PgTable } from "drizzle-orm/pg-core"
import { z } from "zod"

import type { Database } from "../db"
import {
  accessLog,
  accounts,
  people,
  sessions,
  verifications,
  type AccessAction,
} from "../db/schema"
import type { EmailLimit, EmailLogRow } from "../email/send"
import { isEngineError } from "../errors/engine-error"
import { personName, type NameRules } from "../fields/person-name"
import {
  askWithEmailAlone,
  RESET_LINK,
  RESET_LINK_MINUTES,
  RESET_LINKS_AT_MOST,
} from "./password-reset"
import {
  BROWSER_KEY_SECONDS,
  confirmWaitingSignUp,
  forgetBrowser,
  isBrowserOf,
  markedLink,
  newBrowserKey,
  readConfirmLink,
  rememberBrowser,
  replaceWaitingSignUp,
} from "./waiting-sign-up"

// Better-Auth's address for saving the password of a reset link.
const RESET_PASSWORD = "/reset-password"

// The requests where a person ends a session on purpose. A session that ran out
// is cleaned up by other requests and writes nothing.
const SESSION_ENDING_PATHS = new Set([
  "/sign-out",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  RESET_PASSWORD,
])

// The email with the link that confirms an address, for the app to send in its
// own words.
export type ConfirmEmail = {
  to: string
  name: string
  link: string
  // The email's key in the email log.
  key: string
  // Given when somebody forgot the password, for the app to pass on to sendEmail.
  atMost?: EmailLimit
}

// The email with the link to choose a new password. The app makes the link to
// its own page from the token, and logs neither.
export type ResetEmail = Omit<ConfirmEmail, "link" | "atMost"> & {
  token: string
  atMost: EmailLimit
}

// Lets a person who forgot the password choose a new one.
export type PasswordReset = {
  // Only for an account with a password and a confirmed email.
  sendResetEmail: (email: ResetEmail) => Promise<Pick<EmailLogRow, "status">>
  // Runs once the password is saved and the sessions have ended. An error in it
  // changes neither.
  afterPasswordChanged: (person: {
    id: string
    name: string
    email: string
  }) => Promise<Pick<EmailLogRow, "status">>
}

// How many requests one network address may make, by the address asked for,
// counted in the app's own table. Every other address keeps Better-Auth's limit.
export type RequestLimits = {
  // With Better-Auth's columns: key, count and lastRequest.
  table: PgTable
  rules: Record<string, { window: number; max: number }>
  // Left out, only in production.
  enabled?: boolean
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
  // Left out, asking for a reset link is refused.
  passwordReset?: PasswordReset
  // Left out, Better-Auth's own limits count in memory.
  requestLimits?: RequestLimits
}

// The same as an invite's.
const MIN_PASSWORD_LENGTH = 8

// Better-Auth's own default.
const MAX_PASSWORD_LENGTH = 128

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

const SIGN_UP = "/sign-up/email"

// Every app's page for a waiting sign-up. With a token, it asks for a password,
// or says that the link no longer works.
const CONFIRM_PAGE = "/verify-email"

// That page for one link. It keeps the query of the path the link was to open,
// such as /welcome?as=lecturer, so the page can still pass it on.
function confirmPage(token: string, callbackURL: string) {
  const query = new URLSearchParams(callbackURL.split("?")[1])

  query.set("token", token)

  return `${CONFIRM_PAGE}?${query}`
}

const BROWSER_COOKIE = "sign_up_browser"

type HookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0]

type CookieContext = Pick<HookContext, "context" | "setCookie">

const linkQuery = z.object({
  token: z.string(),
  callbackURL: z.string().default("/"),
})

// Gives the browser that signs up a key of its own. Every sign-up gives one,
// so it never tells who has an account.
function giveBrowserKey({ context, setCookie }: CookieContext) {
  const key = newBrowserKey()

  const { name, attributes } = context.createAuthCookie(BROWSER_COOKIE, {
    maxAge: BROWSER_KEY_SECONDS,
  })

  setCookie(name, key, attributes)

  return key
}

// What signing up answers. For an email that already has an account,
// Better-Auth makes the id up.
const signUpAnswer = z.object({
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
})

// Sign-up, sign-in and sessions, the same for every app. Better-Auth's "user"
// is the `people` table, so there is no second user table.
export function createAuth(database: Database, config: AuthConfig) {
  // A failed send throws, so the page that asked says the link was not sent.
  // Each ask is its own email, so the key is new each time and never holds the
  // token.
  async function sendLink(
    person: { id: string; name: string; email: string },
    link: string,
    atMost?: EmailLimit
  ) {
    const sent = await config.sendConfirmEmail({
      to: person.email,
      name: person.name,
      link: await markedLink(database, config.secret, person, link),
      key: `verify_email:${person.id}:${randomUUID()}`,
      atMost,
    })

    if (sent.status === "failed") {
      throw new Error("The confirm-email link was not sent")
    }
  }

  // Runs behind the answer to whoever forgot a password, which is the same
  // whatever happens here.
  async function sendResetLink(
    { id, name, email }: { id: string; name: string; email: string },
    token: string,
    baseURL: string
  ) {
    const [person] = await database
      .select({ emailVerified: people.emailVerified })
      .from(people)
      .innerJoin(accounts, eq(accounts.personId, people.id))
      .where(
        and(
          eq(people.id, id),
          eq(accounts.providerId, "credential"),
          isNotNull(accounts.password)
        )
      )

    // Without a password there is nothing to reset, such as for the system
    // person.
    if (!person) {
      return
    }

    // Somebody else may have signed up with the address, which the confirm link
    // is safe against and a reset link is not.
    if (!person.emailVerified) {
      const link = new URL(`${baseURL}/verify-email`)

      link.searchParams.set("callbackURL", "/")
      await sendLink({ id, name, email }, link.toString(), RESET_LINKS_AT_MOST)

      return
    }

    await config.passwordReset?.sendResetEmail({
      to: email,
      name,
      token,
      key: `password_reset:${id}:${randomUUID()}`,
      atMost: RESET_LINKS_AT_MOST,
    })
  }

  // The password is saved by now, so nothing here may fail the request.
  async function afterReset(person: {
    id: string
    name: string
    email: string
  }) {
    try {
      // Better-Auth keeps the person's ID as the value of each reset link. A
      // waiting sign-up's row holds something else.
      await database
        .delete(verifications)
        .where(eq(verifications.value, person.id))
    } catch {
      console.error(`Older reset links were not deleted: ${person.id}`)
    }

    const tell = async () => {
      try {
        await config.passwordReset?.afterPasswordChanged(person)
      } catch {
        console.error(`Nobody was told of a changed password: ${person.id}`)
      }
    }

    if (config.runAfterAnswer) {
      config.runAfterAnswer(tell())
    } else {
      await tell()
    }
  }

  async function signInConfirmed(context: HookContext, personId: string) {
    await config.afterEmailConfirmed?.(personId)

    const { internalAdapter } = context.context
    const user = await internalAdapter.findUserById(personId)
    const session = await internalAdapter.createSession(personId)

    await setSessionCookie(context, { session, user: user! })
  }

  // Opens a confirm link before Better-Auth does, which would confirm whatever
  // sign-up waits for the address by then. Returns where the link leads, or
  // nothing when no sign-up waits: Better-Auth then opens the app.
  async function openLink(
    context: HookContext,
    { token, callbackURL }: z.infer<typeof linkQuery>
  ) {
    const link = await readConfirmLink(database, config.secret, token)

    if (link.state === "waiting") {
      const cookie = context.context.createAuthCookie(BROWSER_COOKIE)
      const browserKey = context.getCookie(cookie.name)

      const confirmed =
        browserKey &&
        (await isBrowserOf(database, config.secret, link, browserKey)) &&
        (await confirmWaitingSignUp(database, link))

      if (confirmed) {
        await signInConfirmed(context, confirmed.id)

        // Better-Auth checks this too, but only after this hook.
        const trusted = context.context.isTrustedOrigin(callbackURL, {
          allowRelativePaths: true,
        })

        return context.redirect(trusted ? callbackURL : "/")
      }
    }

    // Read again, since it may have been confirmed or replaced meanwhile.
    const now = await readConfirmLink(database, config.secret, token)

    // The page asks for a password while the sign-up still waits: whoever
    // opened the link did not choose the waiting one. For any other link it
    // says that it no longer works.
    return now.state === "none"
      ? undefined
      : context.redirect(confirmPage(token, callbackURL))
  }

  const before = createAuthMiddleware(async (context) => {
    if (context.path === SIGN_UP && config.nameRules) {
      // Before the email is looked up, so a refusal never tells whether it has
      // an account.
      const name = personName(config.nameRules).safeParse(context.body?.name)

      if (!name.success) {
        throw new APIError("BAD_REQUEST", {
          message: name.error.issues[0]?.message,
        })
      }

      return { context: { body: { ...context.body, name: name.data } } }
    }

    const query = linkQuery.safeParse(context.query)

    return context.path === "/verify-email" && query.success
      ? openLink(context, query.data)
      : undefined
  })

  // Better-Auth leaves the account alone when the email already has one. While
  // that email is not confirmed, the new sign-up takes the place of the old.
  // It runs as the first email does, so the answer takes no longer for it.
  const after = createAuthMiddleware(async (context) => {
    const answer = signUpAnswer.safeParse(context.context.returned)

    if (context.path !== SIGN_UP || !answer.success) {
      return
    }

    const { id, name, email } = answer.data.user

    const [existing] = await database
      .select({ id: people.id, emailVerified: people.emailVerified })
      .from(people)
      .where(eq(people.email, email))

    // The account this very sign-up made. Its browser has its key already.
    if (existing?.id === id) {
      return
    }

    const browserKey = giveBrowserKey(context)

    if (!existing || existing.emailVerified) {
      return
    }

    const signUpAgain = async () => {
      const person = await replaceWaitingSignUp(database, config.secret, {
        email,
        browserKey,
        name,
        storedPassword: await context.context.password.hash(
          context.body.password
        ),
      })

      if (person) {
        const link = new URL(`${context.context.baseURL}/verify-email`)

        link.searchParams.set("callbackURL", context.body.callbackURL ?? "/")
        await sendLink(person, link.toString())
      }
    }

    await context.context.runInBackgroundOrAwait(signUpAgain())
  })

  // The page a link opens in another browser sends the name and password here.
  const confirmSignUp = createAuthEndpoint(
    "/confirm-sign-up",
    {
      method: "POST",
      body: z.object({
        token: z.string(),
        name: personName(
          config.nameRules ?? { min: 1, tooShort: "Enter your name." }
        ),
        password: z
          .string()
          .min(
            MIN_PASSWORD_LENGTH,
            `Use at least ${MIN_PASSWORD_LENGTH} characters.`
          )
          .max(
            MAX_PASSWORD_LENGTH,
            `Use at most ${MAX_PASSWORD_LENGTH} characters.`
          ),
      }),
    },
    async (context) => {
      const { token, name, password } = context.body
      const link = await readConfirmLink(database, config.secret, token)

      const person =
        link.state === "waiting" &&
        (await confirmWaitingSignUp(database, link, {
          name,
          storedPassword: await context.context.password.hash(password),
        }))

      if (!person) {
        throw new APIError("BAD_REQUEST", {
          message: "This link no longer works. Sign up again to get a new one.",
        })
      }

      await signInConfirmed(context, person.id)

      return context.json({ status: true })
    }
  )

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
        ...(config.requestLimits && { rateLimit: config.requestLimits.table }),
      },
    }),
    hooks: { before, after },
    plugins: [
      { id: "confirm-sign-up", endpoints: { confirmSignUp } },
      {
        id: "forgot-password",
        onRequest: async (request) =>
          config.passwordReset && askWithEmailAlone(request),
      },
    ],
    rateLimit: config.requestLimits && {
      enabled: config.requestLimits.enabled,
      storage: "database",
      customRules: config.requestLimits.rules,
    },
    // Whoever reads the database cannot open a reset link with it. Every other
    // row stays as it was.
    verification: config.passwordReset && {
      storeIdentifier: {
        default: "plain",
        overrides: { [RESET_LINK]: "hashed" },
      },
    },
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
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      ...(config.passwordReset && {
        resetPasswordTokenExpiresIn: RESET_LINK_MINUTES * 60,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({ user, url, token }) => {
          try {
            // The app's own page is opened, never what the request asked for.
            await sendResetLink(user, token, url.split("/reset-password/")[0]!)
          } catch (error) {
            // One more than the limit is left out in silence.
            if (!isEngineError(error, "LIMIT_EXCEEDED")) {
              console.error(`A link was not sent to somebody: ${user.id}`)
            }
          }
        },
        onPasswordReset: ({ user }) => afterReset(user),
      }),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      // Awaited, or kept running by the app's runAfterAnswer, so the email is
      // sent before a serverless request ends. Sign-up itself still succeeds
      // when the send fails; the person asks again.
      sendVerificationEmail: ({ user, url }) => sendLink(user, url),
      afterEmailVerification: async (user) => {
        await forgetBrowser(database, user.id)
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
      // here is a sign-up. A sign-up that replaces a waiting one
      // logs itself, and one for a confirmed email logs nothing.
      user: {
        create: {
          after: async (user) => {
            await logSession(database, "signed_up", user.id)
          },
        },
      },
      // Signing up is all that makes an account through Better-Auth.
      account: {
        create: {
          after: async (account, context) => {
            if (context?.path === SIGN_UP && account.password) {
              await rememberBrowser(database, config.secret, {
                personId: account.userId,
                storedPassword: account.password,
                browserKey: giveBrowserKey(context),
              })
            }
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
            // A reset takes the rows of sessions that ran out away as well.
            const ranOut =
              context?.path === RESET_PASSWORD &&
              session.expiresAt <= new Date()

            if (
              context?.path &&
              SESSION_ENDING_PATHS.has(context.path) &&
              !ranOut
            ) {
              await logSession(database, "signed_out", session.userId)
            }
          },
        },
      },
    },
  })
}

export type Auth = ReturnType<typeof createAuth>
