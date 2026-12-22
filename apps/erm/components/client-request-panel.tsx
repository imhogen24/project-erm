"use client"

import { FileTextIcon } from "@phosphor-icons/react"

import { ClientRequestTables } from "@/components/client-request-tables"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@imhogen/ui/components/ui/sheet"
import type { ClientRequest } from "@/lib/client-request"

// What the client filled in on the website form, as tables grouped by what the
// answers are about. It slides in from the right and covers half the screen on
// a wide one, scrolls when it is long, and has nothing to edit.
// In the sidebar it opens from a row like the sidebar's links.
export function ClientRequestPanel({
  request,
  inSidebar = false,
}: Readonly<{ request: ClientRequest; inSidebar?: boolean }>) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        {inSidebar ? (
          <button type="button" className="nav-link w-full text-left">
            <FileTextIcon aria-hidden className="nav-icon" />
            <span className="min-w-0 flex-1 truncate">View client request</span>
          </button>
        ) : (
          <Button variant="outline" className="h-10 gap-2 px-4">
            <FileTextIcon aria-hidden className="size-4" />
            View client request
          </Button>
        )}
      </SheetTrigger>
      <SheetContent
        side="right"
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:w-3/4 data-[side=right]:xl:w-1/2"
      >
        <SheetHeader className="border-b pr-14">
          <SheetTitle className="text-lg">Client request</SheetTitle>
          <SheetDescription className="text-sm">
            {`Read only. Request ${request.requestId}.`}
          </SheetDescription>
        </SheetHeader>
        <div
          aria-label="Client request answers"
          className="flex-1 overflow-y-auto p-6"
        >
          <ClientRequestTables request={request} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
