"use client"

import { CaretDownIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"
import { cn } from "@imhogen/ui/lib/utils"

export type WorkPage = { href: string; label: string }

// The phone top bar's Work menu: Your projects and the company pages the
// person's roles open, such as Fabrication, Quality and Archive, as the
// sidebar's Work group lists them, then Invite people for IT/Admin. One menu,
// so the bar keeps its logo whole however many pages a person has.
export function WorkMenu({ pages }: { pages: WorkPage[] }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1 px-1.5 text-sm sm:px-2"
        >
          Work
          <CaretDownIcon aria-hidden className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-48 p-1">
        <nav aria-label="Work" className="flex flex-col">
          {[{ href: "/", label: "Your projects" }, ...pages].map((page) => (
            <Link
              key={page.href}
              href={page.href}
              aria-current={pathname === page.href ? "page" : undefined}
              onClick={() => setOpen(false)}
              className={cn(
                "rounded-[var(--radius-control)] px-3 py-2 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:bg-primary/10",
                pathname === page.href && "bg-muted text-foreground"
              )}
            >
              {page.label}
            </Link>
          ))}
        </nav>
      </PopoverContent>
    </Popover>
  )
}
