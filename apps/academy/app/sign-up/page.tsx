import type { Metadata } from "next"
import Link from "next/link"

import { SignUpForm } from "@imhogen/ui/components/sign-up-form"
import { Agreement } from "@/components/agreement"
import { LookEntrance } from "@/components/look/entrance"
import { personaFrom } from "@/lib/account-details"
import { EXAMPLE_EMAIL, NAME_RULES, pathAs } from "@/lib/auth-page"
import { PRIVACY_PATH, TERMS_PATH } from "@/lib/website-theme"

export const metadata: Metadata = {
  title: "Create your account · IMHOGEN Academy",
}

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
    <LookEntrance
      title="Create your account"
      stage="bench"
      footer={
        <>
          <Agreement
            before="By creating an account you agree to the "
            first={{ text: "terms of service", href: TERMS_PATH }}
            between=". See the "
            second={{ text: "privacy policy", href: PRIVACY_PATH }}
          />
          <p>
            Have an account? <Link href="/sign-in">Sign in</Link>
          </p>
        </>
      }
    >
      <SignUpForm
        confirmPath={pathAs("/", as)}
        checkEmailPath={pathAs("/verify-email", as)}
        exampleEmail={EXAMPLE_EMAIL}
        nameRules={NAME_RULES}
      />
    </LookEntrance>
  )
}
