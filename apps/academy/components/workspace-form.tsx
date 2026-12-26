"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError, FieldGroup } from "@imhogen/ui/components/ui/field"
import { WorkspaceNameField } from "@/components/workspace-name-field"
import { workspaceDetails, type WorkspaceDetails } from "@/lib/account-details"
import { createWorkspaceAction, type SetUpResult } from "@/lib/welcome-actions"

// For someone who set up their account without a workspace and is in none.
export function WorkspaceForm() {
  const router = useRouter()
  const [failed, setFailed] = useState(false)
  // Stays on while the next page opens, so the button cannot be pressed again.
  const [opening, setOpening] = useState(false)

  const form = useForm<WorkspaceDetails>({
    resolver: zodResolver(workspaceDetails, undefined, { raw: true }),
    defaultValues: { workspaceName: "" },
  })

  const busy = form.formState.isSubmitting || opening

  async function onSubmit(values: WorkspaceDetails) {
    setFailed(false)

    // A lost connection throws.
    const result = await createWorkspaceAction(values).catch(
      (): SetUpResult => ({ status: "failed" })
    )

    if (result.status === "made") {
      setOpening(true)
      router.replace(result.path)
      // The menu has the workspace now, and / may be the page already open.
      router.refresh()

      return
    }

    const message =
      result.status === "invalid" ? result.errors.workspaceName?.[0] : undefined

    if (message) {
      form.setError("workspaceName", { message })
    } else {
      setFailed(true)
    }
  }

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="relative w-full sm:w-96"
    >
      <FieldGroup className="gap-6">
        {failed && (
          <FieldError role="alert">
            Your workspace was not made. Try again.
          </FieldError>
        )}
        <Controller
          name="workspaceName"
          control={form.control}
          render={({ field, fieldState }) => (
            <WorkspaceNameField {...field} error={fieldState.error} />
          )}
        />
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full text-base"
          disabled={busy}
        >
          {busy ? "Creating workspace…" : "Create workspace"}
        </Button>
      </FieldGroup>
    </form>
  )
}
