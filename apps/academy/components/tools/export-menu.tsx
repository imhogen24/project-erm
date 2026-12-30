"use client"

import { CaretDownIcon, DownloadSimpleIcon } from "@phosphor-icons/react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@imhogen/ui/components/ui/dropdown-menu"
import { downloadSaved } from "@/lib/download-saved"

export type ExportChoice = { name: string; href: string }

// One button for every file a screen gives. What is typed is saved first.
export function ExportMenu({ choices }: { choices: readonly ExportChoice[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="h-10 gap-2 px-4">
          <DownloadSimpleIcon aria-hidden className="size-4" />
          Export
          <CaretDownIcon aria-hidden className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {choices.map(({ name, href }) => (
          <DropdownMenuItem
            key={name}
            onSelect={() => void downloadSaved(href)}
          >
            {name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
