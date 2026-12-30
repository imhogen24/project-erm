import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { RecordTopBar } from "@imhogen/ui/components/record-top-bar"

// The classes of the line around the project's name.
const classesOf = (showsProject?: boolean) => {
  const html = renderToStaticMarkup(
    <RecordTopBar
      title="A tool"
      state="draft"
      projectHref="/projects/1"
      projectName="Cassava peeler"
      showsProject={showsProject}
      control={[]}
    />
  )

  const line = /class="([^"]*)"><span[^>]*>Cassava peeler</.exec(html)

  return line?.[1]?.split(" ") ?? []
}

describe("the project's name in the head of a tool", () => {
  it("is grey, and gives way on a wide screen, where the sidebar has it", () => {
    expect(classesOf()).toEqual(
      expect.arrayContaining(["text-muted-foreground", "xl:hidden"])
    )
  })

  it("is grey, and stays at every width for a page without that sidebar", () => {
    expect(classesOf(true)).toContain("text-muted-foreground")
    expect(classesOf(true)).not.toContain("xl:hidden")
  })
})
