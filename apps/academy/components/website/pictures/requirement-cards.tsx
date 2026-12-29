import { PictureCards } from "@/components/website/pictures/picture-cards"
import { reportSpecifications } from "@/lib/website-sample"

// The first requirements of the sample, each with its number, its unit and its test.
export function RequirementCards() {
  return (
    <PictureCards
      title="Master design specification"
      rows={reportSpecifications(3).map(
        ({ id, parameter, target, unit, method }) => ({
          key: id,
          answers: [
            ["Spec ID", id],
            ["Specification Parameter", parameter],
            ["Target", target],
            ["Unit", unit],
            ["Verification Method", method],
          ],
        })
      )}
    />
  )
}
