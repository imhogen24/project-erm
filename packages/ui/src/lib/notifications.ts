// What the bell and its panel draw for one notification.
export type NotificationView = {
  id: string
  title: string
  path: string
  createdAt: string
  // Worked out on the server with `timeAgo`, never in the browser.
  timeAgo: string
  read: boolean
}
