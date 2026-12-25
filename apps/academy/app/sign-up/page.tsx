import Link from "next/link"

import { AuthFrame } from "@imhogen/ui/components/auth-frame"
import { SignUpForm } from "@imhogen/ui/components/sign-up-form"
import {
  authPage,
  CONFIRM_PATH,
  EXAMPLE_EMAIL,
  NAME_RULES,
} from "@/lib/auth-page"

// Students and lecturers make their own account here. Which of the two they
// are, their phone and their university are asked after the email is confirmed.
export default function Page() {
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
        confirmPath={CONFIRM_PATH}
        exampleEmail={EXAMPLE_EMAIL}
        nameRules={NAME_RULES}
      />
    </AuthFrame>
  )
}
