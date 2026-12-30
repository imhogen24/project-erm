"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { EnvelopeSimpleIcon } from "@phosphor-icons/react"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"

import {
  authIconClass,
  authInputClass,
  authLabelClass,
} from "@imhogen/ui/components/auth-fields"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import { authClient } from "@imhogen/ui/lib/auth-client"
import { TOO_MANY_REQUESTS } from "@/components/password/refusals"
import { EXAMPLE_EMAIL, FORGOT_PASSWORD_PATH } from "@/lib/auth-page"

// The same words as on the sign-in form.
const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email.")
    .pipe(z.email(`Enter an email address, such as ${EXAMPLE_EMAIL}.`)),
})

export function ForgotPasswordForm() {
  const router = useRouter()
  const [failed, setFailed] = useState<string>()
  const [isLeaving, setIsLeaving] = useState(false)

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  })

  const isBusy = form.formState.isSubmitting || isLeaving

  const send = form.handleSubmit(async ({ email }) => {
    setFailed(undefined)

    const { error } = await authClient.requestPasswordReset({ email })

    // It never says whether the address has an account.
    if (error) {
      setFailed(
        error.status === 429
          ? TOO_MANY_REQUESTS
          : "The link was not sent. Try again."
      )

      return
    }

    setIsLeaving(true)
    router.push(`${FORGOT_PASSWORD_PATH}?${new URLSearchParams({ email })}`)
  })

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()

        if (!isBusy) {
          void send(event)
        }
      }}
    >
      <FieldGroup className="gap-6">
        {failed && <FieldError role="alert">{failed}</FieldError>}
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="email" className={authLabelClass}>
                Email
              </FieldLabel>
              <div className="relative">
                <EnvelopeSimpleIcon className={authIconClass} />
                <Input
                  {...field}
                  onChange={(event) => {
                    setFailed(undefined)
                    field.onChange(event)
                  }}
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder={EXAMPLE_EMAIL}
                  className={authInputClass}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.invalid ? "email-error" : undefined
                  }
                />
              </div>
              {fieldState.invalid && (
                <FieldError id="email-error" errors={[fieldState.error]} />
              )}
            </Field>
          )}
        />
        {/* Not `disabled`, which would take the focus away. */}
        <Button
          type="submit"
          size="lg"
          className="w-full"
          aria-disabled={isBusy}
        >
          {isBusy ? "Sending…" : "Send the link"}
        </Button>
      </FieldGroup>
    </form>
  )
}
