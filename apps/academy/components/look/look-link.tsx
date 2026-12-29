import type { ComponentProps } from "react"

// A link of the public website, to a section or to another page: always a plain one. The
// browser alone moves from these pages, so every click, Back and Forward is its own, and
// nothing is fetched ahead. A router link would share the history with the plain jump to a
// section, and that is where a second click did nothing and Back showed the wrong page.
export function LookLink(props: ComponentProps<"a">) {
  return <a {...props} />
}
