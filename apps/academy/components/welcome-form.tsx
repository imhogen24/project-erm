"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { PhoneIcon } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import {
  authIconClass,
  authInputClass,
} from "@imhogen/ui/components/auth-fields"
import { SearchSelect } from "@imhogen/ui/components/search-select"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  RadioGroup,
  RadioGroupItem,
} from "@imhogen/ui/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { PlanField } from "@/components/plan/plan-field"
import { WorkspaceNameField } from "@/components/workspace-name-field"
import {
  accountDetails,
  accountDetailsFor,
  asksPlan,
  asksWorkspace,
  departments,
  personaNames,
  personas,
  UNIVERSITY_LENGTH,
  type AccountDetails,
  type Persona,
  type SetUp,
} from "@/lib/account-details"
import { planKeys, type PlanKey } from "@/lib/plan-passes"
import type { PaidPlan } from "@/lib/plan-prices"
import { universityOptions } from "@/lib/universities"
import { setUpAccountAction, type SetUpResult } from "@/lib/welcome-actions"

type WelcomeAnswers = AccountDetails & { plan: PlanKey }

// A contact, who confirms supervisors, is asked who they are and gets no
// workspace. Neither does a lecturer who was invited to a project, which follows
// the answer to "I am a".
export function WelcomeForm({
  startsAs,
  setUp,
  sold,
}: {
  startsAs?: Persona
  setUp: SetUp
  // The plans that can be bought. With none, nobody is asked for one.
  sold: PaidPlan[]
}) {
  const router = useRouter()
  const [failed, setFailed] = useState(false)
  // Stays on while the next page opens, so the button cannot be pressed again.
  const [opening, setOpening] = useState(false)

  const form = useForm<WelcomeAnswers>({
    resolver: (values, context, options) =>
      zodResolver(
        accountDetailsFor(setUp, values.persona).extend({
          plan: z.enum(planKeys),
        }),
        undefined,
        { raw: true }
      )(values, context, options),
    defaultValues: {
      persona: startsAs ?? "student",
      phone: "",
      university: "",
      department: "",
      workspaceName: "",
      plan: "academy_free",
    },
  })

  const busy = form.formState.isSubmitting || opening
  const persona = useWatch({ control: form.control, name: "persona" })
  const hasWorkspace = asksWorkspace(setUp, persona)

  const hasPlan = sold.length > 0 && asksPlan(setUp, persona)

  async function onSubmit({ plan, ...values }: WelcomeAnswers) {
    setFailed(false)

    // A lost connection throws.
    const result = await setUpAccountAction(
      values,
      hasPlan ? plan : undefined
    ).catch((): SetUpResult => ({ status: "failed" }))

    if (result.status === "made") {
      setOpening(true)
      router.replace(result.path)

      return
    }

    if (result.status === "failed") {
      setFailed(true)

      return
    }

    // Asked for a workspace the form does not show, they are no longer a contact
    // or invited: the page is read again, with that field.
    if (!asksWorkspace(setUp, values.persona) && result.errors.workspaceName) {
      router.refresh()
    }

    for (const field of accountDetails.keyof().options) {
      const message = result.errors[field]?.[0]

      if (message) {
        form.setError(field, { message })
      }
    }
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
      <FieldGroup className="gap-6">
        {failed && (
          <FieldError role="alert">
            {hasWorkspace
              ? "Your workspace was not made. Try again."
              : "Your details were not saved. Try again."}
          </FieldError>
        )}
        <Controller
          name="persona"
          control={form.control}
          render={({ field, fieldState }) => (
            <FieldSet className="gap-2">
              <FieldLegend className="text-sm">I am a</FieldLegend>
              <RadioGroup
                aria-label="I am a"
                value={field.value}
                // Always has an answer, so pressing the chosen one again
                // keeps it.
                onValueChange={(value) => {
                  if (value !== "") {
                    field.onChange(value)
                  }
                }}
                className="gap-2"
              >
                {personas.map((persona) => (
                  <label
                    key={persona}
                    htmlFor={`persona-${persona}`}
                    className="tile-choice items-center p-3"
                  >
                    <RadioGroupItem
                      value={persona}
                      id={`persona-${persona}`}
                      aria-label={personaNames[persona]}
                    />
                    <span className="text-sm font-medium">
                      {personaNames[persona]}
                    </span>
                  </label>
                ))}
              </RadioGroup>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </FieldSet>
          )}
        />
        <Controller
          name="phone"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="phone" className="text-sm">
                Phone / WhatsApp
              </FieldLabel>
              <div className="relative">
                <PhoneIcon className={authIconClass} />
                <Input
                  {...field}
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+233 XX XXX XXXX"
                  className={authInputClass}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.invalid ? "phone-error" : undefined
                  }
                />
              </div>
              {fieldState.invalid && (
                <FieldError id="phone-error" errors={[fieldState.error]} />
              )}
            </Field>
          )}
        />
        <Controller
          name="university"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="university" className="text-sm">
                University / Organization
              </FieldLabel>
              <SearchSelect
                {...field}
                id="university"
                options={universityOptions}
                searchLabel="Search or type a name"
                maxLength={UNIVERSITY_LENGTH}
                invalid={fieldState.invalid}
                describedBy={
                  fieldState.invalid ? "university-error" : undefined
                }
              />
              {fieldState.invalid && (
                <FieldError id="university-error" errors={[fieldState.error]} />
              )}
            </Field>
          )}
        />
        <Controller
          name="department"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="department" className="text-sm">
                Engineering Department
              </FieldLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  ref={field.ref}
                  id="department"
                  onBlur={field.onBlur}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.invalid ? "department-error" : undefined
                  }
                >
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent>
                  {departments.map((department) => (
                    <SelectItem key={department} value={department}>
                      {department}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldState.invalid && (
                <FieldError id="department-error" errors={[fieldState.error]} />
              )}
            </Field>
          )}
        />
        {hasWorkspace && (
          <Controller
            name="workspaceName"
            control={form.control}
            render={({ field, fieldState }) => (
              <WorkspaceNameField {...field} error={fieldState.error} />
            )}
          />
        )}
        {hasPlan && (
          <Controller
            name="plan"
            control={form.control}
            render={({ field }) => (
              <PlanField
                value={field.value}
                onChange={field.onChange}
                sold={sold}
              />
            )}
          />
        )}
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full text-base"
          disabled={busy}
        >
          {hasWorkspace
            ? busy
              ? "Creating workspace…"
              : "Create workspace"
            : busy
              ? "Saving…"
              : "Save and continue"}
        </Button>
      </FieldGroup>
    </form>
  )
}
