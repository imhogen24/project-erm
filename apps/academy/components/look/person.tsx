"use client"

import { SignOutIcon } from "@phosphor-icons/react"

import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { ThemeButton } from "@imhogen/ui/components/theme-button"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@imhogen/ui/components/ui/tooltip"
import { LookFace } from "@/components/look/face"

// Who is signed in, at the foot of the sidebar: their face, name and email, then the light
// or dark look and Sign out. The face says the whole name and email, as both may be cut off.
export function LookPerson({ name, email }: { name: string; email: string }) {
  return (
    <div className="flex shrink-0 items-center gap-2 p-2 pl-3.5">
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={`Signed in as ${name}`}
              className="flex rounded-full"
            >
              <LookFace name={name} size="large" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" align="start">
            {`Signed in as ${name}, ${email}`}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <span className="flex min-w-0 flex-1 flex-col text-[0.8125rem] leading-[1.125rem]">
        <span className="truncate font-medium text-foreground">{name}</span>
        <span className="truncate">{email}</span>
      </span>
      <div className="look-tools flex shrink-0 items-center">
        <ThemeButton />
        <SignOutButton icon={<SignOutIcon aria-hidden />} />
      </div>
    </div>
  )
}
