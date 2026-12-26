// What the bell and its panel draw for one notification.
export type NotificationView = {
  id: string
  title: string
  // More about it, such as why someone was refused. Drawn under the title.
  text?: string
  path: string
  createdAt: string
  // Worked out on the server with `timeAgo`, never in the browser.
  timeAgo: string
  read: boolean
}
