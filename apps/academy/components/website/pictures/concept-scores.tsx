import { PictureTable } from "@/components/website/pictures/picture-table"
import type { Pictures } from "@/lib/website-pictures"

// The weighted scores of the sample's three concepts, and the winner. On a phone the
// winner is first, as the scores are cut off there.
export function ConceptScores({
  scores: { concepts, criteria, totalWeight },
}: {
  scores: Pictures["scores"]
}) {
  return (
    <div className="flex flex-col gap-6">
      <PictureTable
        title="Weighted Pugh matrix"
        className="mr-(--look-pad) max-md:w-[44rem]"
        columns={[
          ["Selection Criterion", "minmax(0, 1fr)"],
          ["Weight", "5rem"],
          ...concepts.map(
            ({ id, name }) =>
              [
                <span key={id} className="flex flex-col gap-0.5">
                  {id}
                  <span className="line-clamp-2 text-xs font-normal text-muted-foreground">
                    {name}
                  </span>
                </span>,
                "clamp(7.5rem, 10.4vw, 9.25rem)",
              ] as const
          ),
        ]}
        rows={criteria.map(({ row, criterion, weight, scores }) => ({
          key: row,
          cells: [
            criterion,
            weight,
            ...scores.map(({ id, score, weighted }) => (
              <span key={id} className="grid grid-cols-2">
                <span className="text-muted-foreground">{score}</span>
                {weighted}
              </span>
            )),
          ],
        }))}
        foot={[
          "Total",
          totalWeight,
          ...concepts.map(({ id, total }) => (
            <span key={id} className="grid grid-cols-2">
              <span />
              {total}
            </span>
          )),
        ]}
      />
      <PictureTable
        title="Result"
        className="order-first mr-(--look-pad) md:order-none"
        columns={[
          ["Concept", "minmax(0, 1fr)"],
          ["Total", "4.5rem"],
          ["Result", "5.5rem"],
        ]}
        rows={concepts.map(({ id, name, total, outcome }) => ({
          key: id,
          cells: [
            `${id} ${name}`,
            total,
            <span key="outcome" className="font-medium">
              {outcome}
            </span>,
          ],
        }))}
      />
    </div>
  )
}
