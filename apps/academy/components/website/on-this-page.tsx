"use client"

import { useEffect, useState } from "react"

import { LookLink } from "@/components/look/look-link"

// How far under the place where a link to a section stops a heading still counts as read.
const NEAR = 8

// The last section whose heading reached the top of the text, or the last of all at the
// end of the page, where a short one can never reach it.
function sectionBeingRead(ids: readonly string[]): string | undefined {
  const { scrollHeight } = document.documentElement

  if (
    window.scrollY > 0 &&
    window.scrollY + window.innerHeight >= scrollHeight - 1
  ) {
    return ids.at(-1)
  }

  return ids.findLast((id) => {
    const section = document.getElementById(id)

    return (
      section !== null &&
      section.getBoundingClientRect().top <=
        Number.parseFloat(getComputedStyle(section).scrollMarginTop) + NEAR
    )
  })
}

// The sections of a page of text, of which the one being read stands out where the list
// stays in view (app/text-page.css). Without JavaScript it is the plain list.
export function OnThisPage({
  sections,
}: {
  sections: readonly { id: string; title: string }[]
}) {
  const [read, setRead] = useState<string>()
  // As text, so a new array of the same sections changes nothing.
  const ids = sections.map(({ id }) => id).join(" ")

  useEffect(() => {
    const look = () => setRead(sectionBeingRead(ids.split(" ")))

    look()
    window.addEventListener("scroll", look, { passive: true })
    window.addEventListener("resize", look)

    return () => {
      window.removeEventListener("scroll", look)
      window.removeEventListener("resize", look)
    }
  }, [ids])

  return (
    <ul>
      {sections.map(({ id, title }) => (
        <li key={id}>
          <LookLink
            href={`#${id}`}
            aria-current={id === read ? "location" : undefined}
            className="look-link look-focus"
          >
            {title}
          </LookLink>
        </li>
      ))}
    </ul>
  )
}
