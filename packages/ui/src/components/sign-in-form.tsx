"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { EnvelopeSimpleIcon, LockSimpleIcon } from "@phosphor-icons/react"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import { authClient } from "@imhogen/ui/lib/auth-client"

const schemaWith = (exampleEmail: string) =>
  z.object({
    email: z
      .string()
      .trim()
      .min(1, "Enter your email.")
      .pipe(z.email(`Enter an email address, such as ${exampleEmail}.`)),
    password: z.string().min(1, "Enter your password."),
  })

type Values = z.infer<ReturnType<typeof schemaWith>>

export function SignInForm({
  exampleEmail,
  forgotPasswordPath,
}: {
  // Shown in the empty email field, and named when an address is refused.
  exampleEmail: string
  // Where somebody asks for a new password. Left out, there is no link to it.
  forgotPasswordPath?: string
}) {
  const router = useRouter()
  const [failed, setFailed] = useState<string | null>(null)
  const [shown, setShown] = useState(false)

  const form = useForm<Values>({
    resolver: zodResolver(schemaWith(exampleEmail)),
    defaultValues: { email: "", password: "" },
  })

  async function onSubmit(values: Values) {
    setFailed(null)

    const { error } = await authClient.signIn.email(values)

    // Not confirmed yet: Better-Auth has just sent the link again.
    if (error?.status === 403) {
      router.push(`/verify-email?email=${encodeURIComponent(values.email)}`)

      return
    }

    // Only a wrong email or password is 401. Anything else is the server's.
    if (error) {
      setFailed(
        error.status === 401
          ? "Wrong email or password."
          : "Signing in did not work. Try again in a minute."
      )

      return
    }

    router.push("/")
    router.refresh()
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
      <FieldGroup className="gap-6">
        {failed && <FieldError role="alert">{failed}</FieldError>}
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="email" className="text-sm">
                Email
              </FieldLabel>
              <div className="relative">
                <EnvelopeSimpleIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  {...field}
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder={exampleEmail}
                  className="h-12 bg-background ps-10 text-base md:text-base"
                  aria-invalid={fieldState.invalid}
                />
              </div>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="password"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="password" className="text-sm">
                Password
              </FieldLabel>
              <div className="relative">
                <LockSimpleIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  {...field}
                  id="password"
                  type={shown ? "text" : "password"}
                  autoComplete="current-password"
                  className="h-12 bg-background ps-10 pe-16 text-base md:text-base"
                  aria-invalid={fieldState.invalid}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute top-1/2 right-2 -translate-y-1/2"
                  onClick={() => setShown((value) => !value)}
                >
                  {shown ? "Hide" : "Show"}
                </Button>
              </div>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {forgotPasswordPath && (
          // Outside the field, whose label names the input alone.
          <p>
            <Link href={forgotPasswordPath}>Forgot your password?</Link>
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full text-base"
          disabled={form.formState.isSubmitting}
        >
          {form.formState.isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      </FieldGroup>
    </form>
  )
}
