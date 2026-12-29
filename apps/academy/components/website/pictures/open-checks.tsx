import { PictureCards } from "@/components/website/pictures/picture-cards"
import { PictureTable } from "@/components/website/pictures/picture-table"
import { openChecks } from "@/lib/website-pictures"

function Result({ problem }: { problem?: string }) {
  return problem ? (
    <span className="flex flex-col">
      <span className="text-destructive">Failed</span>
      <span className="text-sm text-muted-foreground">{problem}</span>
    </span>
  ) : (
    "Passed"
  )
}

// The checks of the sample's open phase, the failed one last. On a phone the last two,
// as cards.
export function OpenChecks() {
  const checks = openChecks()

  return (
    <>
      <div className="pr-(--look-pad) md:hidden">
        <PictureCards
          title="Checks"
          rows={checks
            .slice(-2)
            .map(({ id, check, found, needed, problem }) => ({
              key: id,
              answers: [
                ["Check", check],
                ["Found", found],
                ["Needed", needed],
                ["Result", <Result key="result" problem={problem} />],
              ],
            }))}
        />
      </div>
      <PictureTable
        title="Checks"
        className="mr-(--look-pad) hidden md:block"
        columns={[
          ["Check", "minmax(0, 1.2fr)"],
          ["Found", "minmax(0, 1fr)"],
          ["Needed", "minmax(0, 1fr)"],
          ["Result", "10.5rem"],
        ]}
        rows={checks.map(({ id, check, found, needed, problem }) => ({
          key: id,
          cells: [
            <span key="check" className="text-foreground">
              {check}
            </span>,
            found,
            needed,
            <Result key="result" problem={problem} />,
          ],
        }))}
      />
    </>
  )
}
