import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/notification-actions"
import { loadNotifications } from "@/lib/notifications"
import { requireSession } from "@/lib/session"
import { NotificationMenu } from "@imhogen/ui/components/notification-menu"

// A Server Component. Every page behind the sign-in already has a person, so
// the bell is only ever drawn for someone signed in.
export async function NotificationBell({
  variant,
}: Readonly<{
  // "popover" under the bar at the top, "sheet" on a phone.
  variant: "popover" | "sheet"
}>) {
  const session = await requireSession()
  const { unread, notifications } = await loadNotifications(session.user.id)

  return (
    <NotificationMenu
      variant={variant}
      opens="below"
      unread={unread}
      notifications={notifications}
      markRead={markNotificationReadAction}
      markAllRead={markAllNotificationsReadAction}
    />
  )
}
