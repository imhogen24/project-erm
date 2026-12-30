// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"

const inOrder = (html: string, role: string) =>
  [
    ...html.matchAll(
      new RegExp(`role="${role}"[^>]*>(?:<span[^>]*>)?([^<]+)`, "g")
    ),
  ].map(([, name]) => name)

it("names its columns in the order of the cells, for a reader that goes by column", () => {
  const html = renderToStaticMarkup(
    <LookList
      label="Failed tests"
      columns={{
        name: "Test",
        state: "State",
        facts: ["Result"],
        action: "Explain",
        texts: ["Why it failed"],
      }}
      template="1fr 1fr 1fr 1fr"
    >
      <LookListRow
        name={<LookListName label="Test">TST-02</LookListName>}
        state={<LookListState label="State">Open</LookListState>}
        facts={<LookListFact label="Result">Fail</LookListFact>}
        texts={<LookListText label="Why it failed">A worn belt</LookListText>}
        action={<LookListAction label="Explain">Button</LookListAction>}
      />
    </LookList>
  )

  const names = inOrder(html, "columnheader")

  expect(names).toEqual(["Test", "State", "Result", "Why it failed", "Explain"])
  expect(inOrder(html, "cell")).toEqual(names)
})
