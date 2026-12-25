// Every screen to check by hand: who to log in as, where to go and what should
// be there. `bun run accounts:doc` writes them to
// docs/ACADEMY_TEST_ACCOUNTS/_.md.
export type Preview = {
  screen: string
  // The email of a seeded account. Left out for a screen open to everyone.
  loginAs?: string
  path: string
  expect: string
}

export const previews: Preview[] = [
  {
    screen: "Your projects, with no projects (RDP-362)",
    path: "/",
    expect:
      'One sheet on the drafting grid, titled "Your projects", with a small drawing and "No projects yet" in it. Any other address, such as /nothing, shows "Page not found" with a Your projects button that leads back here. On a phone (375px) nothing scrolls sideways. Check light and dark.',
  },
]
