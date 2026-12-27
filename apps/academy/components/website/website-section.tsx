import type { ReactNode } from "react"

// One section of the public website, ruled off from the one above it. The top bar's
// links lead to its ID, and stop short of the bar.
export function WebsiteSection({
  id,
  heading,
  children,
}: {
  id: string
  heading: string
  children: ReactNode
}) {
  const headingId = `${id}-heading`

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="website-section scroll-mt-16"
    >
      <h2
        id={headingId}
        className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
      >
        {heading}
      </h2>
      {children}
    </section>
  )
}
