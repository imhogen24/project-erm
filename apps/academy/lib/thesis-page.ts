// Where the keyboard goes on once a button about the thesis is gone.

// The box Review above the sheet of a chapter.
export const CHAPTER_REVIEW_ID = "chapter-review"

// The sheet of a chapter, which takes the focus after the last suggestion is decided.
export const CHAPTER_SHEET_ID = "chapter-sheet"

export const FEEDBACK_ID = "defence-feedback"

export const answerButtonId = (feedbackId: string) => `answer-${feedbackId}`

export const closeButtonId = (feedbackId: string) => `close-${feedbackId}`
