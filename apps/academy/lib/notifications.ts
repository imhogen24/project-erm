import { cache } from "react"

import { getDatabase } from "@/server/database"
import {
  listNotifications,
  unreadCount,
} from "@imhogen/engine/notifications/notifications"
import type { NotificationView } from "@imhogen/ui/lib/notifications"
import { timeAgo } from "@imhogen/ui/lib/time-ago"

// The list shows the latest 20. Older ones are out of scope.
const latest = 20

// The bar has a bell for a phone and one for a wide screen on the same page, so this is
// asked once per request, not once per bell. The times are worked out here, on
// the server, so the browser's clock never changes what is shown.
export const loadNotifications = cache(async (personId: string) => {
  const database = getDatabase()

  const [unread, list] = await Promise.all([
    unreadCount(database, personId),
    listNotifications(database, personId, { limit: latest }),
  ])

  const now = Date.now()

  const notifications: NotificationView[] = list.map((notification) => ({
    id: notification.id,
    title: notification.title,
    text: notification.text ?? undefined,
    path: notification.path,
    createdAt: notification.createdAt.toISOString(),
    timeAgo: timeAgo(notification.createdAt, now),
    read: notification.readAt !== null,
  }))

  return { unread, notifications }
})
