import { layout, type RenderedEmail } from "./html"

type TestPlanData = {
  name: string
  // As the bell says it.
  title: string
  link: string
}

function written(
  { name, title, link }: TestPlanData,
  detail: string
): RenderedEmail {
  const lines = [`Hello ${name},`, `${title}.`, detail]

  return {
    subject: title,
    text: [...lines, `Open the test plan: ${link}`].join("\n\n"),
    html: layout(lines, link, "Open the test plan"),
  }
}

// Sent to the supervisor when a team asks for approval of its test plan.
export const testPlanWaiting = ({
  askedBy,
  ...data
}: TestPlanData & { askedBy: string }) => written(data, `Asked by ${askedBy}.`)

// Sent to the students when the supervisor approves it.
export const testPlanApproved = ({
  approvedBy,
  ...data
}: TestPlanData & { approvedBy: string }) =>
  written(data, `Approved by ${approvedBy}.`)

// Sent to the students when the supervisor asks for changes.
export const testPlanChanges = ({
  comment,
  ...data
}: TestPlanData & { comment: string }) =>
  written(data, `What needs changing: ${comment}`)
