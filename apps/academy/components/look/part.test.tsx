import { isValidElement, type ReactNode } from "react"
// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { LatePart } from "@/components/look/late-part"
import { partOf } from "@/components/look/part"

const isLate = (part: ReactNode) =>
  isValidElement<{ isLate: boolean }>(part) && part.props.isLate

test("a part that is read at once is sent with the page, and one that is not comes later", async () => {
  const quick = await partOf({ isByApp: true, read: async () => "Rows" })

  const slow = await partOf({
    isByApp: true,
    read: () => new Promise(() => {}),
  })

  expect(isLate(quick)).toBe(false)
  expect(isLate(slow)).toBe(true)
  expect(renderToStaticMarkup(quick)).toBe("Rows")
})

test("a page the browser loads waits for its slow part, so it is sent whole", async () => {
  const slow = await partOf({
    isByApp: false,
    read: () => new Promise((resolve) => setTimeout(resolve, 200, "Rows")),
  })

  expect(isLate(slow)).toBe(false)
  expect(renderToStaticMarkup(slow)).toBe("Rows")
})

test("what may not be read is refused with the page", async () => {
  await expect(
    partOf({
      isByApp: true,
      read: () => Promise.reject(new Error("Not found")),
    })
  ).rejects.toThrow("Not found")
})

test("the ghost holds the place of a part that comes late", () => {
  // Never there, as far as this page is sent.
  const Never = () => {
    throw new Promise(() => {})
  }

  const html = renderToStaticMarkup(
    <LatePart isLate ghost="Ghost">
      <Never />
    </LatePart>
  )

  expect(html).toContain("Ghost")
})
