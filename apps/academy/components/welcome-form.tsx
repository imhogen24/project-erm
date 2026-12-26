"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { PhoneIcon, UsersThreeIcon } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { Controller, useForm } from "react-hook-form"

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
import {
  accountDetails,
  accountDetailsFor,
  departments,
  personaNames,
  personas,
  UNIVERSITY_LENGTH,
  type AccountDetails,
  type ContactSetUp,
  type Persona,
} from "@/lib/account-details"
import { universityOptions } from "@/lib/universities"
import { setUpAccountAction, type SetUpResult } from "@/lib/welcome-actions"

// A contact, who confirms supervisors, is asked who they are and gets no
// workspace.
export function WelcomeForm({
  startsAs,
  contact,
}: {
  startsAs?: Persona
  contact: ContactSetUp
}) {
  const router = useRouter()
  const [failed, setFailed] = useState(false)
  // Stays on while the next page opens, so the button cannot be pressed again.
  const [opening, setOpening] = useState(false)

  const form = useForm<AccountDetails>({
    resolver: zodResolver(accountDetailsFor(contact), undefined, {
      raw: true,
    }),
    defaultValues: {
      persona: startsAs ?? "student",
      phone: "",
      university: "",
      department: "",
      workspaceName: "",
    },
  })

  const busy = form.formState.isSubmitting || opening

  async function onSubmit(values: AccountDetails) {
    setFailed(false)

    // A lost connection throws.
    const result = await setUpAccountAction(values).catch((): SetUpResult => ({
      status: "failed",
    }))

    if (result.status === "made") {
      setOpening(true)
      router.replace(result.path)

      return
    }

    if (result.status === "failed") {
      setFailed(true)

      return
    }

    // Asked for a workspace the form does not show, they are no longer a
    // contact: the page is read again, with that field.
    if (contact.isContact && result.errors.workspaceName) {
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
            {contact.isContact
              ? "Your details were not saved. Try again."
              : "Your workspace was not made. Try again."}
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
        {!contact.isContact && (
          <Controller
            name="workspaceName"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="workspace-name" className="text-sm">
                  Workspace Name
                </FieldLabel>
                <div className="relative">
                  <UsersThreeIcon className={authIconClass} />
                  <Input
                    {...field}
                    id="workspace-name"
                    autoComplete="off"
                    placeholder="KNUST MechEng Capstone 2026"
                    className={authInputClass}
                    aria-invalid={fieldState.invalid}
                    aria-describedby={
                      fieldState.invalid ? "workspace-name-error" : undefined
                    }
                  />
                </div>
                {fieldState.invalid && (
                  <FieldError
                    id="workspace-name-error"
                    errors={[fieldState.error]}
                  />
                )}
              </Field>
            )}
          />
        )}
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full text-base"
          disabled={busy}
        >
          {contact.isContact
            ? busy
              ? "Saving…"
              : "Save and continue"
            : busy
              ? "Creating workspace…"
              : "Create workspace"}
        </Button>
      </FieldGroup>
    </form>
  )
}
