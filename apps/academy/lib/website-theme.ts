// The look the public website opens in, whatever the visitor's device prefers. This is
// its one switch: "light" shows the same pages in the light colours, and undefined
// lets them follow the visitor's own choice, as every other page does.
export const websiteTheme: "dark" | "light" | undefined = "dark"

export const PLANS_PATH = "/plans"

export const ABOUT_PATH = "/about"

export const QUESTIONS_PATH = "/faq"

export const TERMS_PATH = "/terms-of-service"

export const PRIVACY_PATH = "/privacy-policy"

export const REFUNDS_PATH = "/delivery-and-refund-policy"

// The quotes from feedback. The page is there only while one is published.
export const QUOTES_PATH = "/feedback"

// The pages of text (lib/texts/). Everybody may read them, whatever their account is like.
export const TEXT_PATHS: readonly string[] = [
  ABOUT_PATH,
  QUESTIONS_PATH,
  TERMS_PATH,
  PRIVACY_PATH,
  REFUNDS_PATH,
]

const websitePaths: readonly string[] = [
  "/",
  PLANS_PATH,
  ...TEXT_PATHS,
  QUOTES_PATH,
]

export const themeOf = (path: string) =>
  websitePaths.includes(path) ? websiteTheme : undefined
