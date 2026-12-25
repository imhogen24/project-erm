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

const KWAKU = "student.lead@university.example"

export const previews: Preview[] = [
  {
    screen: "Sign in (RDP-364)",
    path: "/sign-in",
    expect:
      'The drawing with "Every project, from first brief to thesis, in one place." on the left (hidden on a phone), and Email and Password on the right, with "New to Academy? Create an account" under them and "IMHOGEN Academy" at the bottom. Any other address, such as /, leads here while signed out. A wrong password shows "Wrong email or password." Check light, dark and 375px.',
  },
  {
    screen: "Create your account (RDP-364)",
    path: "/sign-up",
    expect:
      "Full name, Email and Password with Show and Hide. Create account on the empty form names each of the three. A name takes 3 to 100 characters. Signing up opens Check your email, and does the same for an address that already has an account, such as " +
      `${KWAKU}.`,
  },
  {
    screen: "Check your email (RDP-364)",
    path: "/verify-email?email=yaw@university.example",
    expect:
      'The address the link went to, and Send the link again, which says "Sent. Check your inbox." Signing in before confirming opens this page too. To follow a real link, sign up with an email you can open on a server that has a Resend key: the link signs you in and shows Your projects. In another browser it opens "Choose a password" first, with the address, the name to keep or correct, and a password. An old link, such as /verify-email?token=old, shows "This link no longer works".',
  },
  {
    screen: "Your projects, with no projects (RDP-362)",
    loginAs: KWAKU,
    path: "/",
    expect:
      'One sheet on the drafting grid, titled "Your projects", with a small drawing and "No projects yet" in it, and Sign out at the right of the title. Any other address, such as /nothing, shows "Page not found" with a Your projects button that leads back here. On a phone (375px) nothing scrolls sideways. Check light and dark.',
  },
]
