"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"

import {
  FullNameField,
  newPassword,
  NewPasswordField,
} from "@imhogen/ui/components/auth-fields"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError, FieldGroup } from "@imhogen/ui/components/ui/field"
import { personName, type NameRules } from "@imhogen/engine/fields/person-name"
import { authClient } from "@imhogen/ui/lib/auth-client"

const schemaWith = (nameRules: NameRules) =>
  z.object({ name: personName(nameRules), password: newPassword })

type Values = z.infer<ReturnType<typeof schemaWith>>

// Shown when a confirm link opens in a browser that did not sign up: whoever
// signed up may be someone else, so the person chooses their own password.
export function ConfirmSignUpForm({
  token,
  name,
  nameRules,
  confirmPath,
}: {
  // The link's.
  token: string
  // The name given at sign-up, for the person to keep or correct.
  name: string
  nameRules: NameRules
  // The path to open, signed in.
  confirmPath: string
}) {
  const router = useRouter()
  const [failed, setFailed] = useState<string | null>(null)

  const form = useForm<Values>({
    resolver: zodResolver(schemaWith(nameRules)),
    defaultValues: { name, password: "" },
  })

  async function onSubmit(values: Values) {
    setFailed(null)

    const { error } = await authClient.$fetch("/confirm-sign-up", {
      method: "POST",
      body: { ...values, token },
    })

    if (error) {
      setFailed(error.message ?? "Your email was not confirmed. Try again.")

      return
    }

    router.push(confirmPath)
    router.refresh()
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
          {form.formState.isSubmitting ? "Signing in…" : "Confirm and sign in"}
        </Button>
      </FieldGroup>
    </form>
  )
}
