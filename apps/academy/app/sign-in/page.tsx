import type { Metadata } from "next"
import Link from "next/link"

import { SignInForm } from "@imhogen/ui/components/sign-in-form"
import { LookEntrance } from "@/components/look/entrance"
import { EXAMPLE_EMAIL, FORGOT_PASSWORD_PATH } from "@/lib/auth-page"

export const metadata: Metadata = { title: "Sign in · IMHOGEN Academy" }

export default function Page() {
  return (
    <LookEntrance
      title="Sign in"
      stage="finished"
      footer={
        <>
          New to Academy? <Link href="/sign-up">Create an account</Link>
        </>
      }
    >
      <SignInForm
        exampleEmail={EXAMPLE_EMAIL}
        forgotPasswordPath={FORGOT_PASSWORD_PATH}
      />
    </LookEntrance>
  )
}
