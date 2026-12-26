"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { EnvelopeSimpleIcon } from "@phosphor-icons/react"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"

import {
  authIconClass,
  authInputClass,
  FullNameField,
  newPassword,
  NewPasswordField,
} from "@imhogen/ui/components/auth-fields"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import { personName, type NameRules } from "@imhogen/engine/fields/person-name"
import { authClient } from "@imhogen/ui/lib/auth-client"

const schemaWith = (exampleEmail: string, nameRules: NameRules) =>
  z.object({
    name: personName(nameRules),
    email: z.email(`Enter an email address, such as ${exampleEmail}.`),
    password: newPassword,
  })

type Values = z.infer<ReturnType<typeof schemaWith>>

export function SignUpForm({
  confirmPath,
  checkEmailPath = "/verify-email",
  exampleEmail,
  nameRules,
}: {
  // The path the confirm link opens, signed in.
  confirmPath: string
  // The app's Check your email page, with anything its address must hold
  // besides the email.
  checkEmailPath?: string
  // Shown in the empty email field, and named when an address is refused.
  exampleEmail: string
  // How long a name may be, and what a short one is told.
  nameRules: NameRules
}) {
  const router = useRouter()
  const [failed, setFailed] = useState<string | null>(null)

  const form = useForm<Values>({
    resolver: zodResolver(schemaWith(exampleEmail, nameRules)),
    defaultValues: { name: "", email: "", password: "" },
  })

  async function onSubmit(values: Values) {
    setFailed(null)

    // An email that already has an account gets the same answer, so the form
    // never tells who has one.
    const { error } = await authClient.signUp.email({
      ...values,
      callbackURL: confirmPath,
    })

    if (error) {
      setFailed(error.message ?? "The account was not created. Try again.")

      return
    }

    const [path, query] = checkEmailPath.split("?")
    const search = new URLSearchParams(query)

    search.set("email", values.email)
    router.push(`${path}?${search}`)
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
      <FieldGroup className="gap-6">
        {failed && <FieldError role="alert">{failed}</FieldError>}
        <Controller
          name="name"
          control={form.control}
          render={(props) => <FullNameField {...props} />}
        />
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="email" className="text-sm">
                Email
              </FieldLabel>
              <div className="relative">
                <EnvelopeSimpleIcon className={authIconClass} />
                <Input
                  {...field}
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder={exampleEmail}
                  className={authInputClass}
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
          render={(props) => <NewPasswordField {...props} />}
        />
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full text-base"
          disabled={form.formState.isSubmitting}
        >
          {form.formState.isSubmitting ? "Creating account…" : "Create account"}
        </Button>
      </FieldGroup>
    </form>
  )
}
