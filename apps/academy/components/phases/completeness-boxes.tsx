import Link from "next/link"

import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { LookState } from "@/components/look/state"
import { Line } from "@/components/table-line"
import type { MissingAnswer, WorthALook } from "@/lib/completeness"

// The two lists of the page Completeness check. Nothing in them can be changed: each row
// leads to where it is put right. The rows have no ID of their own and never move.

// What keeps the phase from being submitted.
export function MissingAnswersBox({ missing }: { missing: MissingAnswer[] }) {
  const title = "Missing answers"
  const label = `${title}, ${missing.length}`

  return (
    <LookBlock title={title} label={label} count={missing.length}>
      {missing.length === 0 ? (
        <LookNothing title="Nothing is missing" />
      ) : (
        <LookList
          label={label}
          columns={{ name: "Screen", facts: ["Answer", "What is wrong"] }}
          template="14rem minmax(0, 1fr) minmax(0, 1fr)"
        >
          {missing.map(({ screen, path, answer, problem }, index) => (
            <LookListRow
              key={index}
              opens
              name={
                <LookListName label="Screen">
                  <Link href={path} className="look-list-title stretched-link">
                    {screen}
                  </Link>
                </LookListName>
              }
              facts={
                <>
                  {/* A row may be called by what a person typed. */}
                  <LookListFact label="Answer">
                    {answer !== "-" && (
                      <Line typed className="look-ink-full">
                        {answer}
                      </Line>
                    )}
                  </LookListFact>
                  <LookListFact label="What is wrong">
                    {problem === undefined ? (
                      <LookState kind="screen" is="notStarted" />
                    ) : (
                      <Line typed>{problem}</Line>
                    )}
                  </LookListFact>
                </>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

// What stops nothing.
export function WorthALookBox({ rows }: { rows: WorthALook[] }) {
  const title = "Worth a look"
  const label = `${title}, ${rows.length}`

  return (
    <LookBlock title={title} label={label} count={rows.length}>
      {rows.length === 0 ? (
        <LookNothing title="Nothing else to look at" />
      ) : (
        <LookList
          label={label}
          columns={{ name: "Where", facts: ["What"] }}
          template="14rem minmax(0, 1fr)"
        >
          {rows.map(({ where, path, what }, index) => (
            <LookListRow
              key={index}
              opens
              name={
                <LookListName label="Where">
                  <Link href={path} className="look-list-title stretched-link">
                    {where}
                  </Link>
                </LookListName>
              }
              facts={
                <LookListFact label="What">
                  <Line typed className="look-ink-full">
                    {what}
                  </Line>
                </LookListFact>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
