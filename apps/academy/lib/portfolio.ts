import { z } from "zod"

import { requiredText } from "@/lib/account-details"

// What is typed about the portfolio page of a finished project, checked in the browser
// and again on the server.

export const ABOUT_LENGTH = 1000

export const MOST_PICTURES = 6

const CAPTION_LENGTH = 200

export const portfolioMessages = {
  aboutTooLong: "Use at most 1,000 characters.",
  noPicture: "Pick a picture.",
  noCaption: "Write a caption.",
  samePicture: "This picture is already on the page.",
  tooManyPictures: `A page shows at most ${MOST_PICTURES} pictures.`,
  notOffered: "This picture is not in the approved work. Pick another.",
  changedMeanwhile: "Someone else changed this page. Reload to see it.",
} as const

export const aboutFields = z.object({
  about: z.string().trim().max(ABOUT_LENGTH, portfolioMessages.aboutTooLong),
})

export type AboutFields = z.input<typeof aboutFields>

export const pictureFields = z.object({
  pictures: z
    .array(
      z.object({
        // The ID of one of the files offered.
        picture: z
          .string(portfolioMessages.noPicture)
          .min(1, portfolioMessages.noPicture),
        caption: requiredText(portfolioMessages.noCaption, CAPTION_LENGTH),
      })
    )
    .max(MOST_PICTURES, portfolioMessages.tooManyPictures)
    .superRefine((rows, context) => {
      rows.forEach(({ picture }, index) => {
        if (
          picture !== "" &&
          rows.findIndex((row) => row.picture === picture) < index
        ) {
          context.addIssue({
            code: "custom",
            path: [index, "picture"],
            message: portfolioMessages.samePicture,
          })
        }
      })
    }),
})

export type PictureFields = z.input<typeof pictureFields>

// How a phase of the route ended, as the public page says it: never why.
export type ShownResult = "approved" | "thesis_only" | "skipped"

export const shownResultNames = {
  approved: "Approved",
  thesis_only: "Thesis only",
  skipped: "Skipped",
} as const satisfies Record<ShownResult, string>

// "Team of 2 students".
export const teamOf = (students: number) =>
  `Team of ${students} ${students === 1 ? "student" : "students"}`

// How many students let IMHOGEN reuse the work as a template.
export type TemplateReuse = {
  agreed: number
  students: number
  // The reader's own choice. Undefined for anyone but a student.
  mine?: boolean
}
