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

const ABENA = "cad.specialist@university.example"

const AMA = "ops@imhogen.example"

const KOFI = "association.contact@university.example"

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
      '"Page not found", exactly as at /nothing, with a Go to the start page button that leads back to Kwaku\'s workspace. Signed out, the same address leads to Sign in.',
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
      'Leads to / and on to Supervisors to confirm, with no workspace card and no Your projects. Set up your account never shows. The bell shows 3, one for each supervisor that waits for IMHOGEN: "Confirm a supervisor for Workshop Layout Improvement" with "No answer in 5 working days" under it, "Bench-Top Meat Slicer" with "Independent team", and "Solar-Biomass Flash Dryer" with "The contact is on the team". Opening one leads to Supervisors to confirm.',
  },
  {
    screen: "Departments and associations (RDP-368)",
    loginAs: AMA,
    path: "/groups",
    expect:
      'Two boxes: Departments with Mechanical, KNUST and 1 contact; Associations with MechEng Student Assoc. and 1 contact. The menu has one group, Supervisors, with Waiting list, 3 after it, and Departments and associations. Add department with KNUST and Mechanical says "This department is already listed." in the dialog; the domain "university" says "Enter a domain, such as university.edu."; KNUST, Agricultural and "@University.example, uni.example" is listed with 0 contacts in red. Searching "knust" leaves only departments, and "nothing" leaves neither. Check light, dark, the keyboard alone and 375px.',
  },
  {
    screen: "A contact's own page (RDP-368)",
    loginAs: AKUA,
    path: "/",
    expect:
      'Leads to Supervisors to confirm. The menu has one group, Supervisors, with Waiting list and Mechanical. Open Mechanical: its contacts, which have no buttons and no word on how a contact was checked, and Lecturers under them. /groups says "Page not found".',
  },
  {
    screen: "One department, as IMHOGEN staff (RDP-368)",
    loginAs: AMA,
    path: "/groups",
    expect:
      'Open Mechanical. It has the university and "Email domains: university.example" under it, Edit, and the Contacts box: Prof. Akua Sarpong, "Called the department office" under the name, Department contact, and the day over Ama Owusu. Add contact with a new email lists them with "Not signed up yet". student.lead@university.example is refused: "A student cannot be a department contact." The bin asks "Remove Prof. Akua Sarpong?" with Keep them and Remove. Removing them puts "Confirm a supervisor for Cassava Flour Line, 1,000 kg/hr" with "No contact" in the bell. Reset the database afterwards.',
  },
  {
    screen: "An association's contact, who is a student (RDP-368)",
    loginAs: KOFI,
    path: "/",
    expect:
      'Leads to Supervisors to confirm. MechEng Student Assoc. in the menu has its one contact, Kofi Asante, Association admin. The address of Mechanical says "Page not found".',
  },
  {
    screen: "Not a contact (RDP-368)",
    loginAs: KWAKU,
    path: "/groups",
    expect:
      '"Page not found", and the same at the address of Mechanical. No Supervisors group in the menu.',
  },
  {
    screen: "A new contact's first sign-in (RDP-368)",
    loginAs: YAW,
    path: "/welcome",
    expect:
      'First sign in as ops@imhogen.example and add analysis.eng@university.example as a contact of Mechanical. Then, as Yaw: the form starts on Lecturer / Faculty Supervisor, has no Workspace Name, and its button says Save and continue. Student / Design Team Member is refused with "A student cannot be a department contact." Saving it opens Supervisors to confirm. A contact of the association only may choose Student.',
  },
  {
    screen: "A department's lecturers (RDP-369)",
    loginAs: AKUA,
    path: "/",
    expect:
      'Open Mechanical in the menu. Under Contacts, the box Lecturers: Dr. K. Mensah-Bonsu, "Senior Lecturer (Course PM)" under the name, +233501234567, and the day over Prof. Akua Sarpong. Add lecturer with efua.quaye@university.example lists her, and Abena (cad.specialist@university.example) finds in the bell that she is confirmed for Cassava Flour Line, 1,000 kg/hr. n.adjei@mail.example gets "Other email" under it. Refused in the dialog, which keeps what was typed: student.lead@university.example, and a new email with the phone 00233 24 123 4567, both "This person cannot supervise. Their email, phone or account matches a student in Academy."; department.contact@university.example, "You cannot add yourself. Ask IMHOGEN or another contact." The bin asks "Remove Dr. K. Mensah-Bonsu?" with "Teams they already supervise keep them.", and the same person can be added again. Typing part of a name in the search narrows the lecturers; "nothing" says "Nobody matches the search". Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "An association's experts (RDP-369)",
    loginAs: KOFI,
    path: "/",
    expect:
      'Open MechEng Student Assoc. in the menu. It has the box Approved outside experts: Ing. Yaa Boakye, "Production engineer, Boakye Millworks", no phone ("-"), added by Ama Owusu. Add expert asks for Job title and company. No email is ever marked "Other email".',
  },
  {
    screen: "Change to lecturer (RDP-369)",
    loginAs: AMA,
    path: "/groups",
    expect:
      'Change to lecturer beside the title opens a dialog with Email and Why. student.lead@university.example is refused: "This person is a student on a team, so the account stays a student\'s." nobody@university.example says "No account uses this email.", and supervisor.cl3@university.example "This account is a lecturer already." selorm.agbeko@university.example, who left the setup on Student, is changed: "The account is a lecturer\'s now." Before that the same address is refused as a lecturer of Mechanical, and after it it is not, until the database is reset. A contact has no such button, and /groups is "Page not found" for them.',
  },
  {
    screen: "A contact's reminder (RDP-371)",
    loginAs: AKUA,
    path: "/",
    expect:
      'The bell holds "Confirm a supervisor for Cassava Flour Line, 1,000 kg/hr" and the same for Workshop Layout Improvement. Once the job supervisor-reminder-run has run, on a working day after 9:00, it also holds "Reminder: confirm a supervisor for Cassava Flour Line, 1,000 kg/hr" with "Dr. Efua Quaye has waited 3 working days" under it, 3 on the day the database was seeded and more later. Running the job again the same day adds nothing. How to run it is in docs/DEPLOYMENT/_.md, Academy\'s scheduled job. Opening the reminder leads to Supervisors to confirm.',
  },
  {
    screen: "Supervisors to confirm, as IMHOGEN staff (RDP-370)",
    loginAs: AMA,
    path: "/",
    expect:
      'Opens /supervisors: "Supervisors to confirm" and "3 waiting". Waiting for IMHOGEN has IGA-2026-005 (Other email in red, No answer in 5 working days), then IGA-2026-003 (The contact is on the team) and IGA-2026-004 (Independent team). Waiting for a contact has IGA-2026-002. Decided has IGA-2026-001, Confirmed, On the list. The menu has Waiting list with 3 after it. Confirm asks for nothing, and puts nobody on a list. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards if you decided one.',
  },
  {
    screen: "Supervisors to confirm, as a contact (RDP-370)",
    loginAs: AKUA,
    path: "/supervisors",
    expect:
      'Waiting for you has IGA-2026-002: University course, "Mechanical, KNUST" and Abena Darkoa under it, Dr. Efua Quaye, University email, and 3 working days on the day the database was seeded. The menu has Waiting list with 1 after it. Refuse with no reason says "Say why, so the team knows what to do." Confirm asks for her Academic Title; empty, it says "Enter their title." "Confirm and add to the list" moves the row to Decided, with Prof. Akua Sarpong under the date, and the count is gone. Open the page in two browsers first: the second decision says "This request was already decided."',
  },
  {
    screen: "The student is told (RDP-370)",
    loginAs: ABENA,
    path: "/",
    expect:
      'After Prof. Akua Sarpong confirmed her: the bell holds "Dr. Efua Quaye is confirmed for Cassava Flour Line, 1,000 kg/hr". After a refusal it holds "Dr. Efua Quaye was not confirmed for Cassava Flour Line, 1,000 kg/hr" with the reason under it.',
  },
  {
    screen: "A contact on the team (RDP-370)",
    loginAs: KOFI,
    path: "/supervisors",
    expect:
      '"0 waiting", "Nobody is waiting" and "Nothing decided yet". IGA-2026-003 is nowhere, because Kofi leads that team.',
  },
  {
    screen: "Not someone who confirms supervisors (RDP-370)",
    loginAs: KWAKU,
    path: "/supervisors",
    expect: '"Page not found", and no Waiting list in the menu.',
  },
  {
    screen: "Make a workspace (RDP-370)",
    loginAs: ABENA,
    path: "/",
    expect:
      'Abena set up her account and is in no workspace: Your projects holds Workspace Name and Create workspace. Empty, it says "Name your workspace." Sending it opens the new workspace, marked Free. A contact who was removed gets the same.',
  },
]
