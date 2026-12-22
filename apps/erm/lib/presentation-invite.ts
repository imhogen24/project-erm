// D6.2, the presentation meeting invite: once the client has the design
// package (D6.1), the PM schedules the meeting where IMHOGEN walks them
// through the design, and the app sends the client a calendar invite.

export const PRESENTATION_INVITE = "D6.2"

export const YES = "Yes"

export const yesNo = [YES, "No"]

// The script's placeholder the app fills from 1.0 each time the invite is
// sent. Every other [bracket] must be replaced before sending.
export const MEETING_WHEN = "Date/Time"

// The agenda's 5 + 20 + 15 + 5 minutes.
export const PRESENTATION_MINUTES = 45

export const agenda = [
  "1. Review of Original Scope & Constraints (5 mins)",
  "2. 3D Model Walkthrough & Operational Explanation (20 mins)",
  "3. Initial Client Impressions & Q&A (15 mins)",
  "4. Next Steps & Formal Feedback Process Explanation (5 mins)",
]

// The subject of the invite email.
export function presentationSubjectFor(projectName: string) {
  return `Design Presentation Meeting: ${projectName}`
}

// The sheet's script, as written, with `[Client Name]`, `[Project Name]` and
// `[Your Name]` filled in. `[Date/Time]` stays until the invite is sent.
export function presentationScriptFor(input: {
  clientName: string
  projectName: string
  pmName: string
}) {
  return [
    `Dear ${input.clientName}`,
    `Following the delivery of your preliminary design package, we would like to formally present the engineering solutions developed for ${input.projectName}.`,
    "This meeting is a critical milestone where we will demonstrate how the design meets your original technical requirements. Our agenda will be as follows:",
    agenda.join("\n"),
    `Please confirm if [${MEETING_WHEN}] works for your primary decision-makers.`,
    "Best regards",
    `${input.pmName || "[Your Name]"} | IMHOGEN LTD`,
  ].join("\n\n")
}
