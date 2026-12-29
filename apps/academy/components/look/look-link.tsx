import Link from "next/link"
import type { ComponentProps } from "react"

// A link of the public website. Nothing is fetched ahead: its readers are often on a phone
// with a slow connection, and the landing page leads elsewhere for someone signed in.
export function LookLink(props: Omit<ComponentProps<typeof Link>, "prefetch">) {
  return <Link prefetch={false} {...props} />
}
