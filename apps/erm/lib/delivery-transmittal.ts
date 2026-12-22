// D6.1, the client delivery transmittal: the first tool of each client review
// round in Workbook 6. The PM sends the client the Technical Data Package to
// read before the presentation meeting (D6.2); the client opens it on their
// dashboard, which the app records.

export const DELIVERY_TRANSMITTAL = "D6.1"

export const YES = "Yes"

export const yesNo = [YES, "No"]

// The Bill of Materials row is the one row that may go without a file.
export const BILL_OF_MATERIALS = "Preliminary Bill of Materials (If applicable)"

// The sheet's three starting rows of 2.0, which stay on every package.
export const startingFiles = [
  "Phase 1 General Arrangement Drawing",
  "3D Renderings / Concept Visuals",
  BILL_OF_MATERIALS,
]

// The sheet's three starting rows of 2.0 as a table holds them.
export function deliveryTransmittalRows(): { description: string }[] {
  return startingFiles.map((description) => ({ description }))
}

// The sheet's script, kept as written. `[Client Name]`, `[Project Name]` and
// `[Your Name]` are filled in when the record starts.
export function packageScriptFor(input: {
  clientName: string
  projectName: string
  pmName: string
}) {
  return [
    `Dear ${input.clientName}`,
    `The engineering team at IMHOGEN LTD has successfully completed the initial design phase for ${input.projectName}.`,
    "Please find the preliminary Technical Data Package linked above for your review. Note that these are view-only conceptual documents intended to prepare you for our upcoming formal Presentation Meeting.",
    "We strongly advise reviewing these documents internally with your stakeholders prior to our meeting. We will send a calendar invite shortly to walk you through the design decisions and gather your feedback.",
    "Best regards",
    `${input.pmName || "[Your Name]"} | Lead Project Manager`,
  ].join("\n\n")
}

// The email's subject, with the project's name.
export function packageSubjectFor(projectName: string) {
  return `Technical Data Package for review - ${projectName}`
}
