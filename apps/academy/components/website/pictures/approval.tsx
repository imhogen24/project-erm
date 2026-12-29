import { PictureCards } from "@/components/website/pictures/picture-cards"
import { PictureTable } from "@/components/website/pictures/picture-table"
import { phaseApproval } from "@/lib/website-pictures"

// The sign-off of the sample's first phase: the students, then the supervisor. On a
// phone the last student and the supervisor, as cards.
export function Approval() {
  const signatures = phaseApproval()

  return (
    <>
      <div className="pr-(--look-pad) md:hidden">
        <PictureCards
          title="Sign-off"
          rows={signatures
            .slice(-2)
            .map(({ key, role, name, decision, date }) => ({
              key,
              answers: [
                ["Role", role],
                ["Name", name],
                ["Decision", decision],
                ["Date", date],
              ],
            }))}
        />
      </div>
      <PictureTable
        title="Sign-off"
        className="mr-(--look-pad) hidden md:block"
        columns={[
          ["Role", "minmax(0, 1fr)"],
          ["Name", "minmax(0, 1fr)"],
          ["Signs for", "minmax(0, 1.2fr)"],
          ["Decision", "minmax(0, 0.6fr)"],
          ["Date", "7.5rem"],
        ]}
        rows={signatures.map(
          ({ key, role, name, signsFor, decision, date }) => ({
            key,
            cells: [
              role,
              <span key="name" className="text-foreground">
                {name}
              </span>,
              signsFor,
              decision,
              date,
            ],
          })
        )}
      />
    </>
  )
}
