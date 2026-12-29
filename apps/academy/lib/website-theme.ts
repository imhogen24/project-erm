// The look the public website opens in, whatever the visitor's device prefers. This is
// its one switch: "light" shows the same pages in the light colours, and undefined
// lets them follow the visitor's own choice, as every other page does.
export const websiteTheme: "dark" | "light" | undefined = "dark"

export const PLANS_PATH = "/plans"

const websitePaths: readonly string[] = ["/", PLANS_PATH]

export const themeOf = (path: string) =>
  websitePaths.includes(path) ? websiteTheme : undefined
