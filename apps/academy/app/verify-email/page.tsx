import Link from "next/link"

import { AuthFrame } from "@imhogen/ui/components/auth-frame"
import { ConfirmSignUpForm } from "@imhogen/ui/components/confirm-sign-up-form"
import { ResendVerification } from "@imhogen/ui/components/resend-verification"
import { env } from "@/env"
import { authPage, CONFIRM_PATH, NAME_RULES } from "@/lib/auth-page"
import { getDatabase } from "@/server/database"
import { readConfirmLink } from "@imhogen/engine/auth/waiting-sign-up"

const footerLink =
  "font-medium text-foreground underline underline-offset-4 hover:text-primary"

// The link, opened in a browser that did not sign up. The auth sends it here
// (@imhogen/engine/auth/auth) for a name and password before it confirms.
async function ChoosePassword({ token }: { token: string }) {
  const link = await readConfirmLink(
    getDatabase(),
    env.BETTER_AUTH_SECRET,
    token
  )

  if (link.state !== "waiting") {
    return (
      <AuthFrame
        app={authPage}
        title="This link no longer works"
        footer={
          <Link href="/sign-in" className={footerLink}>
            Back to sign in
          </Link>
        }
      >
        <p className="text-base text-[var(--text-body)]">
          If you have not confirmed your email yet,{" "}
          <Link href="/sign-up" className={footerLink}>
            sign up again
          </Link>{" "}
          to get a new link.
        </p>
      </AuthFrame>
    )
  }

  return (
    <AuthFrame app={authPage} title="Choose a password">
      <p className="text-base text-[var(--text-body)]">
        For <span className="font-medium break-all">{link.person.email}</span>
      </p>
      <ConfirmSignUpForm
        token={token}
        name={link.person.name}
        nameRules={NAME_RULES}
        confirmPath={CONFIRM_PATH}
      />
    </AuthFrame>
  )
}

// After sign-up, or a sign-in before the email is confirmed. The link in the
// email confirms it and signs the person in, after a password when it opens in
// another browser.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; token?: string }>
}) {
  const { email, token } = await searchParams

  if (token) {
    return <ChoosePassword token={token} />
  }

  return (
    <AuthFrame
      app={authPage}
      title="Check your email"
      footer={
        <Link href="/sign-in" className={footerLink}>
          Back to sign in
        </Link>
      }
    >
      <p className="text-base text-[var(--text-body)]">
        Open the link we sent
        {email ? (
          <>
            {" "}
            to <span className="font-medium break-all">{email}</span>
          </>
        ) : null}{" "}
        to confirm your email and sign in.
      </p>
      {email && <ResendVerification email={email} confirmPath={CONFIRM_PATH} />}
    </AuthFrame>
  )
}
