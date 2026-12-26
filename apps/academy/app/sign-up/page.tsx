import Link from "next/link"

import { AuthFrame } from "@imhogen/ui/components/auth-frame"
import { SignUpForm } from "@imhogen/ui/components/sign-up-form"
import {
  authPage,
  EXAMPLE_EMAIL,
  NAME_RULES,
  pathAs,
  WELCOME_PATH,
} from "@/lib/auth-page"
import { personaFrom } from "@/lib/account-details"

// Students and lecturers make their own account here. Which of the two they
// are, their phone and their university are asked after the email is confirmed.
// The public website's links say which with `as`, passed on until then.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ as?: string | string[] }>
}) {
  const as = personaFrom((await searchParams).as)

  return (
    <AuthFrame
      app={authPage}
      title="Create your account"
      footer={
        <>
          Have an account?{" "}
          <Link
            href="/sign-in"
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm
        confirmPath={pathAs(WELCOME_PATH, as)}
        checkEmailPath={pathAs("/verify-email", as)}
        exampleEmail={EXAMPLE_EMAIL}
        nameRules={NAME_RULES}
      />
    </AuthFrame>
  )
}
