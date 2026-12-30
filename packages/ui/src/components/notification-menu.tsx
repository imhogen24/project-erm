"use client"

import { BellIcon } from "@phosphor-icons/react"
import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@imhogen/ui/components/ui/sheet"
import {
  NotificationPanel,
  type NotificationActions,
} from "@imhogen/ui/components/notification-panel"
import type { NotificationView } from "@imhogen/ui/lib/notifications"

type Props = NotificationActions & {
  variant: "popover" | "sheet"
  // Where the popover opens from the bell: beside it, as from a sidebar, unless the bell
  // stands in a bar at the top.
  opens?: "beside" | "below"
  unread: number
  notifications: NotificationView[]
}

// The bell and what it opens. The count and the list come from the server and
// are replaced whenever a notification is read, so nothing is kept here but
// whether the panel is open.
export function NotificationMenu({
  variant,
  opens = "beside",
  unread,
  notifications,
  markRead,
  markAllRead,
}: Props) {
  const [open, setOpen] = useState(false)

  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      data-testid="notification-bell"
      aria-label={
        unread > 0 ? `Notifications, ${unread} unread` : "Notifications"
      }
      className="relative size-10"
    >
      <BellIcon className="size-5" />
      {unread > 0 && (
        <span
          data-testid="notification-count"
          data-over={unread > 99 || undefined}
          aria-hidden
          className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-none font-semibold text-primary-foreground"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Button>
  )

  if (variant === "popover") {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          side={opens === "below" ? "bottom" : "right"}
          align={opens === "below" ? "end" : "start"}
          sideOffset={opens === "below" ? 4 : 12}
          aria-label="Notifications"
          className="w-80 gap-0 p-0 text-sm"
        >
          <NotificationPanel
            heading={<h2 className="text-sm font-semibold">Notifications</h2>}
            stacked={false}
            unread={unread}
            notifications={notifications}
            markRead={markRead}
            markAllRead={markAllRead}
            className="max-h-[32rem]"
            onNavigate={() => setOpen(false)}
          />
        </PopoverContent>
      </Popover>
    )
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent side="right" className="gap-0 p-0 data-[side=right]:w-full">
        <SheetDescription className="sr-only">
          Your latest notifications
        </SheetDescription>
        <NotificationPanel
          heading={
            <SheetTitle className="text-sm font-semibold">
              Notifications
            </SheetTitle>
          }
          stacked
          unread={unread}
          notifications={notifications}
          markRead={markRead}
          markAllRead={markAllRead}
          className="h-full"
          onNavigate={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
