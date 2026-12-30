import Link from "next/link"
import { z } from "zod"

import { RESET_LINK_MINUTES } from "@imhogen/engine/auth/password-reset"
import { LookEntrance } from "@/components/look/entrance"
import { ForgotPasswordForm } from "@/components/password/forgot-password-form"
import { FORGOT_PASSWORD_PATH } from "@/lib/auth-page"

const backToSignIn = <Link href="/sign-in">Back to sign in</Link>

// Asks for a link by email, and says so once it did, in the same words whether or not the
// address has an account. Opened by hand, the second sends nothing.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[] }>
}) {
  const { data: email } = z
    .string()
    .min(1)
    .safeParse((await searchParams).email)

  if (email === undefined) {
    return (
      <LookEntrance
        title="Forgot your password?"
        stage="finished"
        footer={backToSignIn}
      >
        <ForgotPasswordForm />
      </LookEntrance>
    )
  }

  return (
    <LookEntrance
      title="Check your email"
      stage="finished"
      footer={backToSignIn}
    >
      <p>
        If <span className="look-ink-full font-medium break-all">{email}</span>{" "}
        has an account, we sent it a link. The link works once, for{" "}
        {RESET_LINK_MINUTES} minutes.
      </p>
      <p>
        <Link href={FORGOT_PASSWORD_PATH}>Ask for another link</Link>
      </p>
    </LookEntrance>
  )
}
