// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { LookDock } from "@/components/look/dock"

test("the place of the message is there for a screen reader before there is a message", () => {
  const empty = renderToStaticMarkup(<LookDock>Save</LookDock>)

  expect(empty).toMatch(/<div class="sr-only"><p role="status"><\/p><\/div>/)

  const saved = renderToStaticMarkup(
    <LookDock message="✓ Saved">Save</LookDock>
  )

  expect(saved).toContain('<p role="status">✓ Saved</p>')

  // Neither takes it out of what is read, as `display: none` does.
  expect(empty + saved).not.toContain("hidden")
  expect(saved).not.toContain("sr-only")
})
