"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"

import {
  newPassword,
  NewPasswordField,
} from "@imhogen/ui/components/auth-fields"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError, FieldGroup } from "@imhogen/ui/components/ui/field"
import { authClient } from "@imhogen/ui/lib/auth-client"
import { TOO_MANY_REQUESTS } from "@/components/password/refusals"
import { FORGOT_PASSWORD_PATH } from "@/lib/auth-page"

// The same as the server's (@imhogen/engine/auth/auth).
const LONGEST = 128

const schema = z.object({
  password: newPassword.max(LONGEST, `Use at most ${LONGEST} characters.`),
})

type Refusal = "link" | "too_many" | "other"

// What Better-Auth says of a link that is too old, used or made up, or whose account is gone.
const DEAD_LINK = new Set(["INVALID_TOKEN", "USER_NOT_FOUND"])

function refusalOf({ status, code }: { status: number; code?: string }) {
  if (status === 429) {
    return "too_many"
  }

  return code !== undefined && DEAD_LINK.has(code) ? "link" : "other"
}

export function ResetPasswordForm({
  token,
  email,
}: {
  // The link's.
  token: string
  // Whose password it changes, to sign in with once it is saved.
  email: string
}) {
  const router = useRouter()
  const [refusal, setRefusal] = useState<Refusal>()
  const [isLeaving, setIsLeaving] = useState(false)

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { password: "" },
  })

  const isBusy = form.formState.isSubmitting || isLeaving

  const save = form.handleSubmit(async ({ password }) => {
    setRefusal(undefined)

    const { error } = await authClient.resetPassword({
      token,
      newPassword: password,
    })

    if (error) {
      setRefusal(refusalOf(error))

      return
    }

    // The link is used now, so this form can never be sent again.
    setIsLeaving(true)

    const signedIn = await authClient.signIn.email({ email, password })

    router.replace(signedIn.error ? "/sign-in" : "/")
  })

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()

        if (!isBusy) {
          void save(event)
        }
      }}
    >
      <FieldGroup className="gap-6">
        {refusal && (
          <FieldError role="alert">
            {refusal === "link" && (
              <p>
                This link no longer works.{" "}
                <Link href={FORGOT_PASSWORD_PATH}>Ask for a new one</Link>.
              </p>
            )}
            {refusal === "too_many" && TOO_MANY_REQUESTS}
            {refusal === "other" && "Your password was not saved. Try again."}
          </FieldError>
        )}
        <Controller
          name="password"
          control={form.control}
          render={({ field, fieldState }) => (
            <NewPasswordField
              field={{
                ...field,
                onChange: (event) => {
                  // Another password does not make a dead link work.
                  setRefusal((now) => (now === "link" ? now : undefined))
                  field.onChange(event)
                },
              }}
              fieldState={fieldState}
            />
          )}
        />
        {/* Not `disabled`, which would take the focus away. */}
        <Button
          type="submit"
          size="lg"
          className="w-full"
          aria-disabled={isBusy}
        >
          {isBusy ? "Signing in…" : "Save and sign in"}
        </Button>
      </FieldGroup>
    </form>
  )
}
