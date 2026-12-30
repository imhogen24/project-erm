import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  LookCell,
  LookEntry,
  LookGroup,
  LookRows,
} from "@/components/look/rows"
import { Line } from "@/components/table-line"
import type { MissingAnswer, WorthALook } from "@/lib/completeness"

// The two lists of the page Completeness check. Nothing in them can be changed: each row
// leads to where it is put right. The rows have no ID of their own and never move.

// What keeps the phase from being submitted.
export function MissingAnswersBox({ missing }: { missing: MissingAnswer[] }) {
  const title = "Missing answers"
  const label = `${title}, ${missing.length}`

  return (
    <LookGroup title={title} label={label} count={missing.length}>
      {missing.length === 0 ? (
        <EmptyState size="inline" className="p-4" title="Nothing is missing" />
      ) : (
        <LookRows label={label} columns={["Screen", "Answer", "What is wrong"]}>
          {missing.map(({ screen, path, answer, problem }, index) => (
            <LookEntry key={index} className="look-missing">
              <LookCell part="name" label="Screen">
                <Link href={path} className="stretched-link">
                  {screen}
                </Link>
              </LookCell>
              {/* A row may be called by what a person typed. */}
              <LookCell
                part="text"
                label="Answer"
                className={answer === "-" ? "look-said" : undefined}
              >
                <Line typed className="text-foreground">
                  {answer}
                </Line>
              </LookCell>
              <LookCell part="text" label="What is wrong">
                <Line typed>{problem}</Line>
              </LookCell>
            </LookEntry>
          ))}
        </LookRows>
      )}
    </LookGroup>
  )
}

// What stops nothing.
export function WorthALookBox({ rows }: { rows: WorthALook[] }) {
  const title = "Worth a look"
  const label = `${title}, ${rows.length}`

  return (
    <LookGroup title={title} label={label} count={rows.length}>
      {rows.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="Nothing else to look at"
        />
      ) : (
        <LookRows label={label} columns={["Where", "What"]}>
          {rows.map(({ where, path, what }, index) => (
            <LookEntry key={index} className="look-missing">
              <LookCell part="name" label="Where">
                <Link
                  href={path}
                  className="stretched-link [overflow-wrap:anywhere]"
                >
                  {where}
                </Link>
              </LookCell>
              <LookCell part="text" label="What">
                <Line typed className="text-foreground">
                  {what}
                </Line>
              </LookCell>
            </LookEntry>
          ))}
        </LookRows>
      )}
    </LookGroup>
  )
}
