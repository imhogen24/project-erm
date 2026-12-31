import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { answerNames, type RatingCount } from "@/lib/page-rating"

const LAST_30_DAYS = "Last 30 days"

const IN_ALL = "In all"

// How visitors rated the page of questions, for IMHOGEN's staff. It is not there before the
// first answer, and no filter of the list over it changes it.
export function QuestionsPageRatings({
  ratings,
}: {
  ratings: readonly RatingCount[]
}) {
  if (ratings.length === 0) {
    return null
  }

  return (
    <LookBlock title="Questions page">
      <LookList
        label="Questions page"
        hasHead
        columns={{ name: "Answer", facts: [LAST_30_DAYS, IN_ALL] }}
        template="minmax(12rem, 1fr) 7rem 5rem"
      >
        {ratings.map(({ answer, last30Days, inAll }) => (
          <LookListRow
            key={answer}
            name={
              <LookListName label="Answer">
                <span className="look-list-title">{answerNames[answer]}</span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label={LAST_30_DAYS} says>
                  <span className="tabular-nums">{last30Days}</span>
                </LookListFact>
                <LookListFact label={IN_ALL} says>
                  <span className="tabular-nums">{inAll}</span>
                </LookListFact>
              </>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
