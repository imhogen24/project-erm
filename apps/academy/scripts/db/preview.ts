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

const ESI = "design.lead@university.example"

const YAW = "analysis.eng@university.example"

const AKUA = "department.contact@university.example"

const AMA = "ops@imhogen.example"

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
      'The address the link went to, and Send the link again, which says "Sent. Check your inbox." Signing in before confirming opens this page too. To follow a real link, sign up with an email you can open on a server that has a Resend key: the link signs you in and shows Set up your account. In another browser it opens "Choose a password" first, with the address, the name to keep or correct, and a password. An old link, such as /verify-email?token=old, shows "This link no longer works".',
  },
  {
    screen: "A workspace (RDP-365)",
    loginAs: KWAKU,
    path: "/",
    expect:
      'Leads to /w/ and the workspace\'s id: "Your projects", "0 projects" and "No projects yet" on the right. In the sidebar, from the top: the logo, the bell and the button that closes it; a card reading Free and KNUST MechEng Capstone 2026; Work with Your projects; then KB, the name, the email and Sign out. No Workspaces group. Close the sidebar and load the page again: it stays closed. Below 1280px a top bar holds the logo, Menu with the same links, the bell and Sign out. Nothing scrolls sideways at 375px. Check light and dark.',
  },
  {
    screen: "Two workspaces and the bell (RDP-365)",
    loginAs: ESI,
    path: "/",
    expect:
      "Opens Cassava Processing Group 2026, marked Pro. The Workspaces group, in the sidebar and in the phone's Menu, lists it first and marked, then KNUST MechEng Capstone 2026, which opens Kwaku's workspace. The bell shows 1. Opening \"You were added to KNUST MechEng Capstone 2026\" goes to that workspace, and the count is gone; it stays gone until the database is reset.",
  },
  {
    screen: "Someone else's workspace (RDP-365)",
    loginAs: KWAKU,
    path: "/w/<the id of Cassava Processing Group 2026, from Esi's address bar>",
    expect:
      '"Page not found", exactly as at /nothing, with a Your projects button that leads back to Kwaku\'s workspace. Signed out, the same address leads to Sign in.',
  },
  {
    screen: "Set up your account (RDP-366)",
    loginAs: YAW,
    path: "/welcome",
    expect:
      '"Set up your account" beside the drawing: I am a, on Student / Design Team Member; Phone / WhatsApp; University / Organization; Engineering Department; Workspace Name; Create workspace; Sign out under it. Any other address, such as /, leads back here. Create workspace on the empty form names the four that are missing. "024 123 4567" is refused; +233 24 123 4567 is not. Typing "kwame" in the university list finds KNUST, and a name that is not listed can be typed and kept. No plan, payment or voucher is asked. Sending it opens the new workspace, marked Free, and the form never shows again until the database is reset. Add ?as=lecturer to start on Lecturer / Faculty Supervisor. Check light, dark, the keyboard alone and 375px.',
  },
  {
    screen: "Set up already (RDP-366)",
    loginAs: KWAKU,
    path: "/welcome",
    expect: "Leads to KNUST MechEng Capstone 2026. The form never shows.",
  },
  {
    screen: "IMHOGEN staff (RDP-367)",
    loginAs: AMA,
    path: "/welcome",
    expect:
      'Leads to /: "Your projects" and "0 projects", with no workspace card. Set up your account never shows. The bell shows 3, one for each supervisor that waits for IMHOGEN: "Confirm a supervisor for Workshop Layout Improvement" with "No answer in 5 working days" under it, "Bench-Top Meat Slicer" with "Independent team", and "Solar-Biomass Flash Dryer" with "The contact is on the team". Opening one leads to /supervisors, "Page not found" until that screen is built.',
  },
  {
    screen: "A contact's reminder (RDP-371)",
    loginAs: AKUA,
    path: "/",
    expect:
      'The bell holds "Confirm a supervisor for Cassava Flour Line, 1,000 kg/hr" and the same for Workshop Layout Improvement. Once the job supervisor-reminder-run has run, on a working day after 9:00, it also holds "Reminder: confirm a supervisor for Cassava Flour Line, 1,000 kg/hr" with "Dr. Efua Quaye has waited 3 working days" under it, 3 on the day the database was seeded and more later. Running the job again the same day adds nothing. How to run it is in docs/DEPLOYMENT/_.md, Academy\'s scheduled job. Opening the reminder leads to /supervisors, "Page not found" until that screen is built.',
  },
]
