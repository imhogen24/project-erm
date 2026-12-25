import Link from "next/link"

import { AuthFrame } from "@imhogen/ui/components/auth-frame"
import { SignInForm } from "@imhogen/ui/components/sign-in-form"
import { authPage, EXAMPLE_EMAIL } from "@/lib/auth-page"

export default function Page() {
  return (
    <AuthFrame
      app={authPage}
      title="Sign in"
      footer={
        <>
          New to Academy?{" "}
          <Link
            href="/sign-up"
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            Create an account
          </Link>
        </>
      }
    >
      <SignInForm exampleEmail={EXAMPLE_EMAIL} />
    </AuthFrame>
  )
}
