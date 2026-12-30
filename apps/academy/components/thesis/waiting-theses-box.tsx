import Link from "next/link"

import { Button } from "@imhogen/ui/components/ui/button"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { LookState } from "@/components/look/state"
import { LookWait } from "@/components/look/wait"
import { thesisPath } from "@/lib/project-paths"
import type { WaitingThesis } from "@/lib/thesis-shown"

const listed = (ids: readonly string[]) => ids.join(", ")

// Why the row is here, with its ring, once in each row: beside the chapters, or beside the
// answers where no chapter waits.
const Waits = ({ children }: { children: string }) => (
  <span className="look-together">
    <span>{children}</span>
    <LookState kind="chapter_review" is="waiting" />
  </span>
)

// The theses with a chapter or an answer that waits for the supervisor, one row for each
// project. Each is decided on its own pages.
export function WaitingThesesBox({
  theses,
  now,
}: {
  theses: WaitingThesis[]
  now: Date
}) {
  return (
    <LookBlock title="Thesis" count={theses.length}>
      <LookList
        label="Thesis"
        columns={{
          name: "Project",
          facts: ["Chapters", "Answers", "Waiting"],
          action: "Review",
        }}
        template="minmax(0, 1.3fr) minmax(0, 1fr) 10.5rem 15rem 4.75rem"
      >
        {theses.map(({ project, chapters, answers, since }) => (
          <LookListRow
            key={project.id}
            opens
            name={
              <LookListName label="Project">
                <span className="look-list-title">{project.name}</span>
                <span className="tabular-nums">{project.code}</span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="Chapters" says>
                  {chapters.length > 0 && <Waits>{listed(chapters)}</Waits>}
                </LookListFact>
                <LookListFact label="Answers" says>
                  {answers.length > 0 &&
                    (chapters.length > 0 ? (
                      listed(answers)
                    ) : (
                      <Waits>{listed(answers)}</Waits>
                    ))}
                </LookListFact>
                <LookListFact label="Waiting">
                  <LookWait since={since} now={now} />
                </LookListFact>
              </>
            }
            action={
              <LookListAction label="Review">
                <Button asChild variant="secondary">
                  <Link
                    href={thesisPath(project.id)}
                    className="stretched-link"
                    aria-label={`Review the thesis of ${project.name}`}
                  >
                    Review
                  </Link>
                </Button>
              </LookListAction>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
