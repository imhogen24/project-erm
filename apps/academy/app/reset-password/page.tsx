import Link from "next/link"
import { z } from "zod"

import { readResetLink } from "@imhogen/engine/auth/password-reset"
import { LookEntrance } from "@/components/look/entrance"
import { ResetPasswordForm } from "@/components/password/reset-password-form"
import { FORGOT_PASSWORD_PATH } from "@/lib/auth-page"
import { getAuth } from "@/server/auth"

// Where the link in the email leads. Opening it never uses the link up: only saving a
// password does.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  const { data: token } = z
    .string()
    .min(1)
    .safeParse((await searchParams).token)

  const person = token && (await readResetLink(getAuth(), token))

  if (!person) {
    return (
      <LookEntrance
        title="This link no longer works"
        stage="finished"
        footer={<Link href="/sign-in">Back to sign in</Link>}
      >
        <p>
          <Link href={FORGOT_PASSWORD_PATH}>Ask for a new link</Link>
        </p>
      </LookEntrance>
    )
  }

  return (
    <LookEntrance title="Choose a new password" stage="finished">
      <p>
        For{" "}
        <span className="look-ink-full font-medium break-all">
          {person.email}
        </span>
      </p>
      <ResetPasswordForm token={token} email={person.email} />
    </LookEntrance>
  )
}
