import { samples } from "./samples"

// Every screen to check by hand: who to log in as, where to go and what should
// be there. `bun run accounts:doc` writes them to
// docs/ACADEMY_TEST_ACCOUNTS/_.md.
//
// A list that every sample project is in is described by its first rows and never by
// all of them, or each new sample would change these texts.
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

const FINANCE = "finance@imhogen.example"

const KOFI = "association.contact@university.example"

const SUPERVISOR = "supervisor.cl3@university.example"

const KOJO = "test.engineer@university.example"

const AKOSUA = "visiting.lecturer@university.example"

const KWAME = "line.lead@university.example"

const AKUA_MENSIMAH = "line.analyst@university.example"

const NANA_YAA = "test.lead@university.example"

const AMA_OSEI = "dryer.lead@university.example"

const ADWOA = "association.lead@university.example"

const MENTOR = "mentor@millworks.example"

const EFUA = "process.lead@university.example"

const MAWULI = "process.analyst@university.example"

const SELORM = "selorm.agbeko@university.example"

const EFUA_DARKO = "concept.lead@university.example"

const KWESI = "research.lead@university.example"

const SELASI = "meeting.lead@university.example"

const DZIFA = "check.lead@university.example"

const EFUA_LAMPTEY = "emails.lead@university.example"

const CLIENT = "client.viewer@example.com"

const AFIA = "fee.lead@university.example"

const OWNER = "overview.owner@university.example"

const screens: Preview[] = [
  {
    screen: "Public website (RDP-477)",
    path: "/",
    expect:
      'Signed out, a dark page whatever the device prefers, with white main buttons: "Your final-year engineering project, from first brief to thesis" beside the sample project\'s machine, like the photo of a finished product, which stands on a window of the app and out of it. The supervisor asks on DS-014 if it fits through a workshop door, Abena\'s answer is typed, and "800 mm" lights up beside the machine. Then One phase at a time: the page moves and a round plate stays, and the machine on it goes from a space of light through clay, glass, heat and its loose parts to the machine at work and the bound thesis, never two large at once. With each step a light runs around the plate and a name at the left gets its tick (on a phone P1 to P7 at the foot). Press a name to go to it. With less motion, or without JavaScript, the seven stand under each other. Then Which route is yours? with four rows of 7, 5, 6 and 8 phases: press one, and its phases open with their own numbers. Then Decide with numbers (three concepts, 4.79 first, beside a requirement with its list open), Supervisors never pay (a dial with 6 of 7 checks, a comment being written, whose arrow opens the panel of DS-014, and three signatures that lead to Approve and P2), Hand in a thesis on a light surface, whose Preview has four pages, Start free (the three plans in one frame, each with who it is for, its prices for 32 and 16 weeks, five lines with a tick and Start Project, and a row that leads to /plans), and Start with a brief. At the end is the footer, the same on /plans: the small round orange mark with its three sails, alone at the left, and four columns of links, Academy, Get started, IMHOGEN and Follow us, on a phone two beside each other under the mark. The mark leads to the top of this page. The key T changes nothing here. Click Routes twice, open Plans and press Back: the landing page stands at Which route is yours? again. Signed in, the same address leads to your workspace. Check the keyboard alone, less motion, 375px, and the light page by taking the class "dark" off both `<html>` and the page\'s outer element, `.look`.',
  },
  {
    screen: "Plans and prices (RDP-505)",
    path: "/plans",
    expect:
      'The same dark look, signed in or out: "Plans." and "Every project starts on Academy Free." with the switch 16 weeks or 32 weeks, on 32 at first with what it saves. Under it Academy Free, Capstone Pro and Studio AI side by side, each with one Start Project, white for Academy Free alone; the switch changes the two prices and nothing else. Then Compare the plans, open, in five groups, where a tick or a short line stands alone and the names of the plans stay in view; then The closing fee (`/plans#closing-fee`) in three cells, GHS 200, 320 and 150, and one last button. On a phone the plans stand under each other, and the comparison shows the one picked over it. Routes and Supervisors in the top bar lead to those sections of the landing page.',
  },
  {
    screen: "About (RDP-514)",
    path: "/about",
    expect:
      "A page of text in the dark look, signed in or out, like the four below: its sections at the left, on a phone first, and a link to one stops under the top bar. Who runs Academy, the story from KNUST, the method, the four routes and the three kinds of team, then Start Project. The footer leads here from the column Academy, and to the other four from the row under the columns. /academy/about leads here, and /pricing and /academy/pricing lead to /plans.",
  },
  {
    screen: "Questions and answers (RDP-514)",
    path: "/faq",
    expect:
      "Three groups of questions, every answer open, each with an address of its own, such as /faq#locked-phases. While whatWorks.closingPayment is off nothing says how to pay or how to split the fee. Before Contact is one quiet line, Was this page helpful?, with Helpful, Partly helpful and Unhelpful (RDP-519). An answer gives way to Thank you., also without JavaScript, and ops@imhogen.example reads the counts under Received feedback.",
  },
  {
    screen: "Quotes from feedback (RDP-519)",
    path: "/feedback",
    expect:
      "In their own words., with the newest quote on one sheet of white paper, lit from its right foot, and the other in a row under it: the shorter a quote, the larger. We changed the guard once is a student's, with View project to /p/sampgrater22; the supervisor's has no such link. Role, institution and part, and no name anywhere. Feedback stands in the footer after Refunds. /academy/feedback leads here. After portfolio.lead@university.example and supervisor.cl3@university.example press Take back on /feedback/give, this is Page not found signed out and the link in the footer is gone; student.lead@university.example then lands on /feedback/give, ops@imhogen.example on /feedback/received, and finance@imhogen.example gets Page not found. ops@imhogen.example can publish the quote of Prof. Akua Sarpong, and all is back. Check dark, light, the keyboard alone, 375px and 320px. Reset the database afterwards.",
  },
  {
    screen: "Terms of service (RDP-514)",
    path: "/terms-of-service",
    expect:
      '"In effect from" and a day, five numbered sections and Contact. Under the form of /sign-up the terms and the privacy policy open in a new tab. As fee.lead@university.example the terms and the refund policy stand under the pay button of Closing fee.',
  },
  {
    screen: "Privacy policy (RDP-514)",
    path: "/privacy-policy",
    expect:
      '"In effect from" and a day, four numbered sections and Contact. A fifth, AI helpers, is there only with a key for the AI.',
  },
  {
    screen: "Delivery and refund policy (RDP-514)",
    path: "/delivery-and-refund-policy",
    expect:
      '"In effect from" and a day, and a table of what is delivered, how and when, whose rows are blocks on a phone. /academy/delivery-and-refund-policy leads here.',
  },
  {
    screen: "Sign in (RDP-364)",
    path: "/sign-in",
    expect:
      'The form stands in the middle of the left half, with "New to Academy? Create an account" under it. The finished machine of the landing page fills a dark panel at the right, also in light colours, and on a phone the panel is under the form. Create an account changes the picture softly. Any other address, such as /projects, leads here while signed out; / is the public website. A wrong password shows "Wrong email or password." Check light, dark and 375px.',
  },
  {
    screen: "Create your account (RDP-364)",
    path: "/sign-up",
    expect:
      "Full name, Email and Password with Show and Hide, beside the glowing box with the brief in it. On a phone the box is whole under the form, or left out where there is no room, as at 320 by 640. Create account on the empty form names each of the three. A name takes 3 to 100 characters. Signing up opens Check your email, and does the same for an address that already has an account, such as " +
      `${KWAKU}.`,
  },
  {
    screen: "Check your email (RDP-364)",
    path: "/verify-email?email=yaw@university.example",
    expect:
      'The address the link went to beside the glowing box with the brief, and Send the link again, which says "Sent. Check your inbox." Signing in before confirming opens this page too. To follow a real link, sign up with an email you can open on a server that has a Resend key: the link signs you in and shows Set up your account. In another browser it opens "Choose a password" first, beside the machine in clay, with the address, the name to keep or correct, and a password. An old link, such as /verify-email?token=old, shows "This link no longer works".',
  },
  {
    screen: "Forgot your password? (RDP-500)",
    path: "/forgot-password",
    expect:
      'Email and Send the link, beside the finished machine, from "Forgot your password?" on Sign in. The empty form says "Enter your email." Any address opens Check your email. Send it with ' +
      `${KWAKU} and with an address that has no account: the words are the same. A fourth email to one address within 30 minutes is not sent, and nothing says so.`,
  },
  {
    screen: "Check your email, after a forgotten password (RDP-500)",
    path: "/forgot-password?email=ama@university.example",
    expect:
      '"If ama@university.example has an account, we sent it a link. The link works once, for 30 minutes.", with Ask for another link and Back to sign in. Opening this address sends nothing.',
  },
  {
    screen: "Choose a new password (RDP-500)",
    path: "/reset-password?token=old",
    expect:
      'This link no longer works, with Ask for a new link and Back to sign in, as for a link that is too old or used, and for no token. To follow a real link, ask for one with an email you can open on a server that has a Resend key: it opens Choose a new password with "For" and the address, and one field, and Save and sign in opens your projects. Every other device is then signed out.',
  },
  {
    screen: "The family: every part of Academy (RDP-501)",
    path: "/design",
    expect:
      "One phase of the sample project with its ring as large as a poster, and the same ring in the menu, the bar, the head, the dial, the search and a row. Submit for review, Send back and Approve change all of them at once. Under it the ten rings with every state, the scale, the colours, and every control, row, panel and message as the real part. Light turns all of it, and On a phone shows the page in a window of 390px. It opens for everyone who knows the address, signed in or not. No page leads to it, and its head says noindex.",
  },
  {
    screen: "Public demo overview (RDP-407)",
    path: "/demo",
    expect:
      'Automated Cassava Peeler & Grater Prototype with badges "Product design" and "Sample project", About the project (a dial with 1 of 7 approved, Final-Year Capstone, GHS 4,800, 65 kg), five team members without emails or phones, and seven phases (P1 Approved with a full ring, P2 Open with a partly filled one, P3–P7 Not open yet and empty, the same in the sidebar). The sidebar has no bell, person, Sign out, Your projects or Standards and methods; at its head is the small round mark, alone, and at its foot are Start Project (to /sign-up?as=student) and Sign in. At 375px the top bar has the round mark, Menu (with both links at its foot) and Start Project. Check light, dark and 375px.',
  },
  {
    screen: "Public demo phases (RDP-407)",
    path: "/demo/phases/02B",
    expect:
      'P2 Concepts, Open: six Draft screens, G-2.1 to G-2.6 Passed, G-2.7 Failed ("Still open: RSK-C4."), Release list all Checked and Pending, and Sign-off all Pending with no buttons. Visit /demo/phases/02A for Approved P1 (eight Locked screens, all checks Passed, Issued, four approvals). /demo/phases/02C says "Page not found".',
  },
  {
    screen: "Public demo screens, drawings and comments (RDP-407)",
    path: "/demo/tools/02B-P4.3",
    expect:
      'P4.3 Believe & Pugh, Draft, read only with no Save, Submit, Edit, Export PDF, Export data or Reply: Believe averages 0.831, 0.628, 0.665; Pugh totals 4.79, 3.82, 3.59; C1 Winner; RSK-C4 Open with Dr. K. Mensah-Bonsu and Abena Darkoa\'s thread. Visit /demo/tools/02A-P1.6 (Locked, DS-014 thread), /demo/tools/02B-P4.2 (C1 Pass, C2 Conditional, C3 Fail) and /demo/tools/02A-P1.1 (drawing opens large while signed out). /demo/tools/02A-P9 says "Page not found".',
  },
  {
    screen: "A workspace (RDP-365)",
    loginAs: KWAKU,
    path: "/",
    expect:
      'Leads to /w/ and the workspace\'s id: "Your projects", "1 project" and its row on the right. In the sidebar, from the top: the small round mark, the bell and the button that closes it; Search; a card reading Free and KNUST MechEng Capstone 2026; Work with Your projects; at the foot, Standards and methods; then KB, the name, the email, the light or dark mode button and Sign out. No Workspaces group. Close the sidebar and load the page again: it stays closed. Dark for whoever never chose a look, also on a light device. Below 1280px a top bar holds the small round mark, Menu with the same links, the bell, the same button and Sign out. Nothing scrolls sideways at 375px. Check light and dark.',
  },
  {
    screen: "Two workspaces and the bell (RDP-365)",
    loginAs: ESI,
    path: "/",
    expect:
      "Opens Cassava Processing Group 2026, marked Pro. The Workspaces group, in the sidebar and in the phone's Menu, lists it first and marked, then KNUST MechEng Capstone 2026, which opens Kwaku's workspace. The bell shows 3. Opening \"You were added to KNUST MechEng Capstone 2026\" goes to that workspace, and the count is 2; it stays so until the database is reset.",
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
      '"Set up your account" beside the machine in glass, which stays while the form scrolls: I am a, on Student / Design Team Member; Phone / WhatsApp; University / Organization; Engineering Department; Workspace Name; Create workspace; Sign out under it. Any other address, such as /, leads back here. Create workspace on the empty form names the four that are missing. "024 123 4567" is refused; +233 24 123 4567 is not. Typing "kwame" in the university list finds KNUST, and a name that is not listed can be typed and kept. No plan, payment or voucher is asked. Sending it opens Invitations, since Yaw is invited to a project, and the menu has the new workspace, marked Free. The form never shows again until the database is reset. Add ?as=lecturer to start on Lecturer / Faculty Supervisor. Check light, dark, the keyboard alone and 375px.',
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
      'Leads to / and on to Supervisors to confirm or replace, with no workspace card and no Your projects. Set up your account never shows. The bell shows 3, one for each supervisor that waits for IMHOGEN: "Confirm a supervisor for Workshop Layout Improvement" with "No answer in 5 working days" under it, "Bench-Top Meat Slicer" with "Independent team", and "Solar-Biomass Flash Dryer" with "The contact is on the team". Opening one leads to Supervisors to confirm or replace.',
  },
  {
    screen: "Departments and associations (RDP-368)",
    loginAs: AMA,
    path: "/groups",
    expect:
      'Two boxes: Departments with Mechanical, KNUST and 1 contact; Associations with MechEng Student Assoc. and 1 contact. The menu has two groups: Supervisors, with Waiting list, 3 after it, Teams, and Departments and associations; and IMHOGEN, with Received feedback. Add department with KNUST and Mechanical says "This department is already listed." in the dialog; the domain "university" says "Enter a domain, such as university.edu."; KNUST, Agricultural and "@University.example, uni.example" is listed with 0 contacts in red. Searching "knust" leaves only departments, and "nothing" leaves neither. Check light, dark, the keyboard alone and 375px.',
  },
  {
    screen: "A contact's own page (RDP-368)",
    loginAs: AKUA,
    path: "/",
    expect:
      'Leads to Supervisors to confirm or replace. The menu has Work with Invitations, 1 after it, and Feedback, and Supervisors, with Waiting list, Teams and Mechanical. Open Mechanical: its contacts, which have no buttons and no word on how a contact was checked, and Lecturers under them. /groups says "Page not found".',
  },
  {
    screen: "One department, as IMHOGEN staff (RDP-368)",
    loginAs: AMA,
    path: "/groups",
    expect:
      'Open Mechanical. It has the university and "Email domains: university.example" under it, Edit, and the Contacts box: Prof. Akua Sarpong, "Called the department office" under the name, Department contact, and the day over Ama Owusu. Add contact with a new email lists them with "Not signed up yet". student.lead@university.example is refused: "A student cannot be a department contact." The bin asks "Remove Prof. Akua Sarpong?" with Keep them and Remove. Removing them puts "Confirm a supervisor for Cassava Flour Line, 1,000 kg/hr" with "No contact" in the bell. Reset the database afterwards.',
  },
  {
    screen: "Department vouchers (RDP-449)",
    loginAs: FINANCE,
    path: "/",
    expect:
      'Leads to Vouchers, the first of two links in the menu, under Finance. Two rows for Mechanical, KNUST: K7QW-4MZT-9RXA, 10 teams, Used 0 of 10, GHS 1,500, Active, and HW3N-8TBC-6PYE, 12 teams, GHS 1,800, Stopped. Searching "k7qw 4mzt" leaves the first, and "nothing" says "No voucher matches" with Clear search. Create voucher: 9 teams says "A voucher is for at least 10 teams.", 10 shows GHS 1,500 before it is saved, and the new voucher\'s page opens with its code. /groups and any project say "Page not found". Check light, dark, the keyboard alone and 375px.',
  },
  {
    screen: "One voucher (RDP-449)",
    loginAs: FINANCE,
    path: "/finance/vouchers",
    expect:
      'Open the row of K7QW-4MZT-9RXA. The code with Copy and Active are under the title, then four figures (Used 0 of 10, Teams paid for, Amount, Each team GHS 150), Teams with "No team has used it yet", History with Created, and the box Voucher with reference BANK-2026-1187. Change last day adds "Last day changed from … to …". Stop voucher asks for a reason and adds "Stopped: …"; the page then says Stopped and has no buttons. Reset the database afterwards.',
  },
  {
    screen: "Feedback about Academy (RDP-518)",
    loginAs: KWAKU,
    path: "/feedback/give",
    expect:
      'Feedback is in Work. Your role is Student already. Picking Automated Cassava Peeler & Grater Prototype puts Product design in Part of Academy and brings Phase. Send with only a rating says "Write what works well or what needs to improve." under both texts, and keeps the rating. A sent one is in Your feedback, under the one that is there with parts-list.png. academy@imhogen.com stands beside the form, or under it on a phone. As ops@imhogen.example and finance@imhogen.example this says "Page not found", with no link in the menu. With the project picked and What works well filled in, a tick box asks whether it may be a quote on the website. As department.contact@university.example the quote is Allowed, not published, with Take back. Check light, dark, the keyboard alone, 375px and 320px.',
  },
  {
    screen: "Received feedback (RDP-518)",
    loginAs: AMA,
    path: "/feedback/received",
    expect:
      'In the group IMHOGEN of the menu, with the number of new ones after it, and in Ctrl+K. Five samples: 5 received, 4.2 on average, two of them Published. State on New leaves two and the average follows, and searching "parts list" leaves one. Under the list is Questions page, once somebody answered on /faq: each answer in the last 30 days and in all. As finance@imhogen.example or a student it says "Page not found".',
  },
  {
    screen: "One piece of feedback (RDP-518)",
    loginAs: AMA,
    path: "/feedback/received/<the id of student.lead@university.example>",
    expect:
      'New with "4 Mildly agree", both texts, the screenshot, which opens in a new tab, who wrote it, and History. Mark as reviewed makes it Reviewed, takes one off the number in the menu and adds a line to History.',
  },
  {
    screen: "Payments (RDP-450)",
    loginAs: FINANCE,
    path: "/finance/payments",
    expect:
      'The second link under Finance. One row for each project with a payment, the last changed first. State on To refund leaves Cassava Grater with Folding Stand: Received GHS 150, To refund GHS 50, Part paid. Searching "afia" finds it too, and "nothing" says "No payment matches" with Clear search. The address keeps both. As ops@imhogen.example, a student and supervisor.cl3@university.example the address says "Page not found". Check light, dark, the keyboard alone and 375px, where each row has its amounts under its name.',
  },
  {
    screen: "Refunding what was paid too much (RDP-450)",
    loginAs: FINANCE,
    path: "/finance/payments/<the id of IGA-2026-447, from its row>",
    expect:
      'Three charges, each with Refund; use that of the newest, of Afia Konadu, which has Counted GHS 0 and Paid too much GHS 50. The dialog says "It goes back to Afia Konadu, the way it was paid." and "Write a reason." when it is empty. Then the refund is On its way with Practice refund, a page that stands in for Paystack. Money arrives makes it Refunded, and as fee.lead@university.example the page Closing fee still has Left to pay GHS 100, with "GHS 50 refunded" and the day in Payments. Refund fails makes it Failed, with Try again and Mark as paid back (How, Reference, Paid back on), and a line in the bell. Reset the database afterwards.',
  },
  {
    screen: "Refunding a whole fee (RDP-450)",
    loginAs: FINANCE,
    path: "/finance/payments/<the id of IGA-2026-410, from its row>",
    expect:
      'Cassava Grater with Safety Guard, Paid, with Refund the whole fee in the title row. "Refund the whole fee, GHS 200?" names Adjoa Sarpong and what is locked. Afterwards the state is Refunded, its public address /p/ says "Page not found", the project stays Finished, and its leader has Refunded on Closing fee and can start a new payment. Reset the database afterwards.',
  },
  {
    screen: "A department's vouchers, for its contact (RDP-449)",
    loginAs: AKUA,
    path: "/",
    expect:
      'Open Mechanical in the menu. The box Vouchers, above Contacts, has one row: K7QW-4MZT-9RXA with Copy, "10 of 10 left" and the last day. The stopped voucher, an amount and a reference are not there. /finance/vouchers says "Page not found". As ops@imhogen.example the box is not on the page.',
  },
  {
    screen: "An association's contact, who is a student (RDP-368)",
    loginAs: KOFI,
    path: "/",
    expect:
      'Leads to Flash Dryer Research 2026. MechEng Student Assoc. in the menu, under Supervisors, has its one contact, Kofi Asante, Association admin. The address of Mechanical says "Page not found".',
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
      'First sign in as ops@imhogen.example and add analysis.eng@university.example as a contact of Mechanical. Then, as Yaw: the form starts on Lecturer / Faculty Supervisor, has no Workspace Name, and its button says Save and continue. Student / Design Team Member is refused with "A student cannot be a department contact." Saving it opens Invitations, since Yaw is invited to a project too. A contact of the association only may choose Student.',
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
      'The bell holds "Confirm a supervisor for Cassava Flour Line, 1,000 kg/hr" and the same for Workshop Layout Improvement and for Cassava Slicer for Cooperatives, which Ama Owusu confirmed. Once the job supervisor-reminder-run has run, on a working day after 9:00, it also holds "Reminder: confirm a supervisor for Cassava Flour Line, 1,000 kg/hr" with "Dr. Efua Quaye has waited 3 working days" under it, 3 on the day the database was seeded and more later. Running the job again the same day adds nothing. How to run it is in docs/DEPLOYMENT/_.md, Academy\'s scheduled job. Opening the reminder leads to Supervisors to confirm or replace.',
  },
  {
    screen: "Supervisors to confirm or replace, as IMHOGEN staff (RDP-370)",
    loginAs: AMA,
    path: "/",
    expect:
      'Opens /supervisors: "Supervisors to confirm or replace" and "3 waiting". Waiting for IMHOGEN has IGA-2026-005 (Other email as a chip, No answer in 5 working days), then IGA-2026-003 (The contact is on the team) and IGA-2026-004 (Independent team). Waiting for a contact has IGA-2026-002. Decided has the samples whose supervisor is there, Confirmed, On the list, and near the end IGA-2026-009, Confirmed by Ama Owusu. The menu has Waiting list with 3 after it. Confirm asks for nothing, and puts nobody on a list. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards if you decided one.',
  },
  {
    screen: "Supervisors to confirm or replace, as a contact (RDP-370)",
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
    loginAs: SELORM,
    path: "/projects",
    expect:
      'Dr. Selorm Agbeko set up an account and is in no workspace and on no project: Your projects holds Workspace Name and Create workspace. Empty, it says "Name your workspace." Sending it opens the new workspace, marked Free.',
  },
  {
    screen: "Your projects (RDP-372)",
    loginAs: KWAKU,
    path: "/",
    expect:
      '"1 project". The row of Automated Cassava Peeler & Grater Prototype has an empty dial, Product design, IGA-2026-001, "Your roles: PL" and Setting up. In the title row Start new project is grey and no link, and says "Academy Free allows 1 active project." Check light, dark and 375px.',
  },
  {
    screen: "Your projects across workspaces (RDP-372)",
    loginAs: ABENA,
    path: "/",
    expect:
      "Opens Flour Line Team 2026: its three projects, Product design, New process line and Improving a process, then the two cassava projects of other workspaces, each with its own workspace under it. In the title row Start new project is grey and no link, because Capstone Pro allows 3 active projects. Cassava Grater with Interlocked Hopper says P1 In review, and Cassava Peeler for Small Processors P1 Open.",
  },
  {
    screen: "Start new project (RDP-372)",
    loginAs: ESI,
    path: "/",
    expect:
      "In Cassava Processing Group 2026, Start new project opens the form. Create project on the empty form names every missing answer. New processing line or plant design with No shows New process line with its phases P3 to P8, and with Yes shows Research. Existing workshop or factory process optimization with No shows Improving a process. Open scientific question or feasibility study first, or Yes, shows Research with its phases P1 to P8. Department starts on Mechanical, KNUST, and takes a name that is not listed. The first output with No shows Product design, its seven phases and what it leaves out. A complete form opens the project with an ID of its own, IGA- and the year, and Esi is its PL. Check the keyboard alone.",
  },
  {
    screen: "A project (RDP-372)",
    loginAs: KWAKU,
    path: "/projects/<the id of IGA-2026-001, from its tile>",
    expect:
      'What is next: a dial with 3 of 4 set up, Calendar, "Waits for Dr. K. Mensah-Bonsu to agree" and Open Calendar. Setup comes before Phases and has Project form, Team and Supervisor done, and Calendar "Waiting for the supervisor". Each row opens its page. Phases has P1 to P7 with AG-1 to AG-7 and no dates yet. The menu has the way back, the card marked Product, Overview, Project form, Team, Calendar and Limits, then Phases with seven folders, each with Checks and sign-off, whose screens are all grey. Close project asks for a reason; closing moves it to Closed, takes every button away, and Start new project works again. As ops@imhogen.example the same address says "Page not found". Reset the database afterwards.',
  },
  {
    screen: "The project form (RDP-372)",
    loginAs: ABENA,
    path: "/projects/<the id of IGA-2026-002>/form",
    expect:
      'New processing line or plant design is chosen, and a new title can be saved ("✓ Saved"). Changing the kind of team says "Withdraw the supervisor first, then change the kind of team." The first output and Save changes ask "Change the route to Product design?", with Keep it and Change route. On IGA-2026-001, where Abena does not lead, the form is plain text. Reset the database afterwards.',
  },
  {
    screen: "The team (RDP-372)",
    loginAs: KWAKU,
    path: "/projects/<the id of IGA-2026-001>/team",
    expect:
      'Four students, Kwaku first, Yaw as Pending, and "Nobody yet: TE Prototype & Test Engineer". Inviting a fifth is refused in the dialog: "Academy Free allows 4 students in a team." Send again on the day of the seed says "This was sent today already." The Supervisor box has the phone and Confirmed, with Invite someone else and Withdraw. As Esi there is no phone and only Leave.',
  },
  {
    screen: "Another supervisor (RDP-372)",
    loginAs: ABENA,
    path: "/projects/<the id of IGA-2026-005>/team",
    expect:
      'Dr. Nana Adjei waits for IMHOGEN, "No answer in 5 working days". Invite someone else with supervisor.cl3@university.example: Confirmed at once, the invitation Pending, and the old request leaves the waiting list of ops@imhogen.example. Reset the database afterwards.',
  },
  {
    screen: "The calendar, as the supervisor (RDP-372)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-001>/calendar",
    expect:
      '4 Jan 2027, then 15 Jan, 29 Jan, 11 Feb, 24 Feb, 8 Mar, 26 Mar and 15 Apr 2027, and in red "The 16 weeks end on 26 Apr 2027, after the defence on 15 Apr 2027." Send back with no reason says "Say what needs changing." Agree makes the project Ready and opens its first phase: under Phases, Design Brief is a link and starts with the problem statement of the project form, and Cycle Execution Plan starts with the weeks of the calendar. Kwaku finds "Automated Cassava Peeler & Grater Prototype is ready to start" in the bell. The Team page has Name a new leader: with Esi and Yes, the project says "Page not found" for Kwaku. Reset the database afterwards.',
  },
  {
    screen: "The calendar, as the leader (RDP-372)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-004>/calendar",
    expect:
      'An empty calendar. Picking a start date fills the seven target dates, and the weeks and starts follow each date picked. Save draft says "✓ Saved". Propose to supervisor says "Your supervisor must accept and be confirmed first." Leaving with unsaved dates asks first.',
  },
  {
    screen: "An invitation as a student (RDP-372)",
    loginAs: YAW,
    path: "/",
    expect:
      "Set up your account comes first, on Student, then Invitations with the cassava project, Kwaku Boateng and As a student. Accept opens the project. After that / opens Yaw's own workspace, with the cassava project and KNUST MechEng Capstone 2026 on its tile. Reset the database afterwards.",
  },
  {
    screen: "An invitation as a mentor (RDP-372)",
    loginAs: AKUA,
    path: "/",
    expect:
      "Opens Supervisors to confirm or replace, and the menu has Invitations with 1 after it. Accept Solar-Biomass Flash Dryer: the project opens, its Team page has no email address and no button but Leave. The menu now has Your projects, which opens /projects with that project, and so does the way back inside it. Reset the database afterwards.",
  },
  {
    screen: "What waits, for a student (RDP-479)",
    loginAs: "returned.lead@university.example",
    path: "/",
    expect:
      'The row of Cassava Peeler with Foot Pedal has a small light and "3 waiting for you". Its Overview starts with What is next: a dial with 0 of 7 approved, the task "Time ten strokes of the pedal with a full drum" with Open minutes, the mention on DS-014, which opens that comment, and "P1 was sent back" with why. Phases has a ring for each, partly filled for P1, and P2 says "Opens when P1 is approved". Check light, dark, the keyboard alone, 390px and 1440px.',
  },
  {
    screen: "What waits, for a supervisor (RDP-479)",
    loginAs: SUPERVISOR,
    path: "/",
    expect:
      'Your projects has a strip above the list, such as "10 waiting for your review", whose Phases to review opens /reviews, the longest waiting first. Each row has a dial with the approved phases in full orange and the open one half as strong. The Overview of Cassava Grater with Interlocked Hopper has "P1 is ready for review" with Review phase under What is next; its student does not have that row.',
  },
  {
    screen: "A table on a phone (RDP-479)",
    loginAs: "meeting.lead@university.example",
    path: "/projects/<the id of IGA-2026-464, from its tile>/meetings",
    expect:
      "At 390px each meeting is a row: the leaf of its day, its title over its kind, the state as a ring with its word at the right, and under them When, Where and People. At 320px the day and its times stand on one line, and the page does not scroll sideways. So it is on /finance/vouchers as finance@imhogen.example, and on /reviews as supervisor.cl3@university.example, where Review is a small button.",
  },
  {
    screen: "A department on a small phone (RDP-479)",
    loginAs: AKUA,
    path: "/groups/<the id of Mechanical, from the menu>",
    expect:
      "At 320px the page does not scroll sideways. Under Vouchers the code K7QW-4MZT-9RXA stands under Code with its whole Copy button beside it, and Copy works.",
  },
  {
    screen: "A long state on a small phone (RDP-479)",
    loginAs: "closing.lead@university.example",
    path: "/projects/<the id of IGA-2026-445, from its tile>/thesis",
    expect:
      'At 320px, under Chapters, the card of CH-07 has "Waiting for the supervisor" under Supervisor review as one whole chip, with nothing cut off.',
  },
  {
    screen: "Target dates on a phone (RDP-479)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008, from its tile>",
    expect:
      'At 320px, under Phases, each phase has its gate and its date under its name, and a date such as 1 Feb 2027 stays in one piece, also in the rows that say "Data changed" or "Version 2".',
  },
  {
    screen: "The phases of a project (RDP-373)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>",
    expect:
      'The menu has the group Phases with seven folders. Brief and specifications is open and holds Checks and sign-off, then Design Brief, Life Phase Analysis, Life Phase Reqs, System Reqs, Env & Reg Reqs, Master Design Spec, Plan & Strategy and Cycle Execution Plan, each with the mark of a draft. Concepts holds Checks and sign-off, TrfP & Operators, Function Structure, Morph Matrix, Concept Synthesis, Believe & Pugh and Organ & Topology, the six grey and no links, and so are V&V Charter & BCs and FEA Results & Opt in Simulation. The same group is in the phone\'s Menu. The address /tools/02B-P3a under the project leads back here. As ops@imhogen.example the address of a screen says "Page not found".',
  },
  {
    screen: "Work, the list (RDP-413)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>/work",
    expect:
      'Work is in the menu after Overview. "1 to do, 8 finished". To do holds AG-1 Check, sign and submit, PL, DE, AN, Open, 18 Jan 2027, and no screen. Finished holds the eight screens of P1, Draft, each with its ring and "Nothing missing". All also has the phases to come, Not open yet, whose screens are no links. Mine leaves out Env & Reg Reqs, which AN leads. Emptying a required answer of Master Design Spec moves it to To do with "1 answer". On IGA-2026-009, as test.engineer@university.example, To do holds ACT-01 and ACT-02 with their minutes, and each link opens the minutes. As ops@imhogen.example the address says "Page not found". Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "Work, the cycles (RDP-413)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-006, from its tile>/work?view=cycles",
    expect:
      'Eight cycles from 4 Jan to 26 Apr 2027. Cycle 1 has Weeks 1–2, P1 (AG-1), 9 planned and 8 finished. The chip Now is on one cycle, whose work is under the table. Cycle 2 shows its own work, all Not open yet, and a reload keeps it. On IGA-2026-001, as student.lead@university.example, it says "The calendar is not agreed yet" with Open calendar.',
  },
  {
    screen: "Open screens and pinned pages (RDP-513)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>/calendar",
    expect:
      'At the foot of the window are P1.1 Design Brief, P1.6 Master Design Spec and P2.2 Cycle Execution Plan with their rings, and one press opens each: the page then goes on into its entry. Close on the open one leads to its neighbour. A screen opened from the menu stands last. In the menu, under Search, Pinned has P1.6 Master Design Spec and Calendar, also on Your projects, there with the name of the project. The pushpin beside Calendar in the slim bar says "Unpin this page". At 390px there is no strip, and Menu has Pinned and Open. Check light, dark and the keyboard alone.',
  },
  {
    screen: "Design Brief (RDP-378)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006>/tools/02A-P1.1",
    expect:
      'P1.1 Design Brief, Draft, with the document control: Prepared by Not assigned, Checked by Dr. K. Mensah-Bonsu, SUP. The seven texts of the sheet are filled in and Verified, then six stakeholders on Yes, four boundaries on Locked and the context diagram, which opens again with Edit. Typing saves by itself ("✓ Saved"), and is there after a reload. A changed drawing is saved too, and is there after a reload. Gap Identified on Draft, or one boundary on Open, fails G-1.1 on the phase page by its name. No table has Add row. There is no Submit, Approve or Request a change. Check light, dark, the keyboard alone and 375px, where each table row is a card.',
  },
  {
    screen: "Life Phase Analysis (RDP-378)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006>/tools/02A-P1.2",
    expect:
      "P1.2 Life Phase Analysis: two tables with the same ten rows, 1. Planning & Design to 10. Disposal / Recycling, all filled in, with Mapped? and Complete? on Yes in every row. Emptying one cell of 9. Storage / Idle turns its Mapped? to No at once, and G-1.2 on the phase page fails and names that row. Check light, dark, the keyboard alone and 375px.",
  },
  {
    screen: "Plan & Strategy (RDP-378)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006>/tools/02A-P2.1",
    expect:
      "P2.1 Plan & Strategy: the steps P2.1 to P2.8, the first seven on Done. Owner Role takes one or more of the five student roles, each named in full. No list offers Approved. The owner of P2.8 is SUP and its status On approval, both plain text. P2.4 on In Progress fails G-1.5 on the phase page by its name. Check light, dark, the keyboard alone and 375px.",
  },
  {
    screen: "Cycle Execution Plan (RDP-378)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006>/tools/02A-P2.2",
    expect:
      'P2.2 Cycle Execution Plan: five cycles over weeks 1–2, 3–5, 6–8, 9–11 and 12–16. Under them First week 1, Last week 16, Total weeks 16 and Total student hours 194. End Week 15 in CATK5 turns its duration to 4 and Total weeks to 15 at once. End Week 11 there says "The end week cannot be before the start week." and leaves its duration and Total weeks empty. Start Week 1 in CATK2 says "CATK2 cannot start before CATK1 ends." Both count as missing on the phase page. Check light, dark, the keyboard alone and 375px.',
  },
  {
    screen: "Scope & SIPOC (RDP-393)",
    loginAs: KWAME,
    path: "/projects/<the id of IGA-2026-015, from its tile>/tools/03A-P1.1",
    expect:
      "P1.1 Scope & SIPOC, in the menu under Map the current process. Four boundaries, whose ID, parameter and source cannot be typed in, with no Add row; STK-01 to STK-05; SIP-01 to SIP-05. Under them Boundaries confirmed 4 of 4, Stakeholders interviewed 5 of 5 and SIPOC stages verified 5 of 5, then the diagram, which opens again with Edit. Verified By lists the five student roles in full. SIP-04 on No shows 4 of 5 at once, and Add row shows 5 of 6. Check light, dark, the keyboard alone and 375px, where each row is a card. As supervisor.cl3@university.example there is nothing to type in but a comment. Reset the database afterwards.",
  },
  {
    screen: "Gemba & Issues Log (RDP-393)",
    loginAs: KWAME,
    path: "/projects/<the id of IGA-2026-015>/tools/03A-P1.2",
    expect:
      "P1.2 Gemba & Issues Log: OBS-01 to OBS-05 and ISS-01 to ISS-05, with Observations 5, SOP deviations 4, Issues 5 and High-severity issues 3 under them, then the canvas for photos. Emptying the finding of OBS-03 shows 4 and 3 at once. Removing OBS-02 leaves the other IDs as they are, and Add row gives OBS-06. Reset the database afterwards.",
  },
  {
    screen: "Process Sequence & VSM (RDP-394)",
    loginAs: KWAME,
    path: "/projects/<the id of IGA-2026-015>/tools/03A-P1.3",
    expect:
      "P1.3 Process Sequence & VSM: STP-01 to STP-12 with Seq 1 to 12, then Process cycle efficiency with Total lead time 271.5, PCE 29.1%, Target PCE 35% and Below target, improve in P2, then the value stream map. Cycle 7 and wait 3 on STP-06 show 241.5 and 32.7% at once, and a wait of -1 says Enter 0 or more minutes. Add row gives STP-13; Move STP-13 up puts it before STP-12 with Seq 12, and the focus stays on the row. Move up is off on the first row, Move down on the last. Check light, dark, the keyboard alone and 375px, where the buttons are at the foot of each card. As supervisor.cl3@university.example there is nothing to type in and no move button. Reset the database afterwards.",
  },
  {
    screen: "Stakeholder Review (RDP-394)",
    loginAs: KWAME,
    path: "/projects/<the id of IGA-2026-015>/tools/03A-P1.4",
    expect:
      "P1.4 Stakeholder Review: REV-01 to REV-03, all Closed, with Corrections 3, Closed 3 and Open 0, then the Current-state baseline, four lines that all say Passed. REV-02 on Open turns the last line to Failed at once. Stakeholders lists STK-01 to STK-05 by role, Map Element the twelve steps and the five SIPOC stages. After STP-07 is removed on P1.3, REV-02 says STP-07 is not one of the options. Reset the database afterwards.",
  },
  {
    screen: "The checks of Map the current process (RDP-394)",
    loginAs: KWAME,
    path: "/projects/<the id of IGA-2026-015>/phases/03A",
    expect:
      'P1 Map the current process, Open, PG-1, with four screens. CHK-01 to CHK-04 Passed, CHK-03 with "12 steps, PCE 29.1%" and the note "PCE is below the target of 35%. Improve it in P2.", CHK-04 with "3 of 3 closed". REL-01 to REL-04 on Checked, and nobody signed. Kwame signs three times, then Submit for review works. BND-02 on Pending or STK-03 on Scheduled fails CHK-01 by name, and REV-02 on Open fails CHK-04 with "Still open: REV-02." Reset the database afterwards.',
  },
  {
    screen: "The limits of Improving a process (RDP-394)",
    loginAs: "supervisor.cl3@university.example",
    path: "/projects/<the id of IGA-2026-015>/limits",
    expect:
      "Target PCE 35 in % and Minimum process steps 8, both At least and used in P1. Change refuses 120 for the first with Enter a number from 1 to 100, and 8.5 for the second with Enter a whole number from 1 to 50. With a minimum of 13, CHK-03 fails. Reset the database afterwards.",
  },
  {
    screen: "Life Phase Reqs, System Reqs and Env & Reg Reqs (RDP-379)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006>/tools/02A-P1.3",
    expect:
      'P1.3 Life Phase Reqs: LP-001 to LP-012, all Verified, and under them Requirements 12, Fixed 5, Strong 6, Wish 1 and Verified 12. The bin of LP-003 asks "Remove LP-003?"; then the others keep their IDs and "Add at least 12 rows." is under the table. Add row gives LP-013, and removing that and adding again LP-014. Priority lists Fixed (F), Strong (S) and Wish (W). The same at tools/02A-P1.4 with SR-001 to SR-012 (7, 5 and 0) and at tools/02A-P1.5 with ER-001 to ER-008 (5, 2 and 1). LP-011 on Draft, or removed, fails G-1.6 on the phase page. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
  },
  {
    screen: "Master Design Spec (RDP-379)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006>/tools/02A-P1.6",
    expect:
      'P1.6 Master Design Spec: DS-001 to DS-021, all Complete, with Specifications 21, Fixed 11, Strong 9, Wish 1 and TBD or gaps 0, then CNF-01 to CNF-03, all Closed, and Open conflicts 0. Hovering a picked ID shows its statement; it opens nothing. Emptying the Unit of DS-001, or "TBD" as its Verification Method, turns Complete? to "TBD or gap" at once and fails G-1.3 by its name. Comparison Between opens Up to: 100 there says "The upper value must be above the target value." Is empties both numbers and opens Target in words. A conflict with one ID says "Pick at least two."; one that is Open, or No under Verified?, fails G-1.4. After LP-003 is removed, DS-003 says "LP-003 is not one of the options". Row DS-014 has the number 1, and the supervisor\'s comment with Abena\'s reply is also under the sheet. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
  },
  {
    screen: "Comments on a row, as the supervisor (RDP-389)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-006, from its tile>/tools/02A-P1.6",
    expect:
      'Each row has a speech bubble after its ID, and DS-014 the number 1, though nothing in the sheet can be typed in. It opens a panel from the right, "DS-014" over "Master design specification", with "@Abena Darkoa will this fit through a workshop door with the hopper on?" and Abena\'s answer. On DS-001, typing "@ab" offers "Abena Darkoa, Analysis & Simulation Engineer"; Enter picks her, and Escape closes the list and then the panel, with focus back on the bubble and the text kept. Sent, DS-001 has the number 1, and under the sheet the comment is below "DS-001 · Master design specification", which leads back to the row. Abena finds "Dr. K. Mensah-Bonsu mentioned you on P1.6, DS-001" in the bell, once, and Esi "New comment on P1.6, DS-001"; both open the row and its panel. Resolve takes the number away and folds the thread. Check light, dark, the keyboard alone and 375px, where the panel fills the screen. Reset the database afterwards.',
  },
  {
    screen: "Comments on a row that was removed (RDP-389)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>/tools/02A-P1.6",
    expect:
      'After a comment on DS-001: with DS-001 removed and the sheet saved, its thread under the sheet says "DS-001 · Master design specification · Row removed", still with Reply and Resolve. DS-002 keeps only its own. A row just added has a bubble once it is saved, and no comments. With the panel of a row open in another browser while the row is removed here, Comment there says "That row is no longer there. Reload the page." and keeps the text. Reset the database afterwards.',
  },
  {
    screen: "An association's mentor comments (RDP-389)",
    loginAs: MENTOR,
    path: "/projects/<the id of IGA-2026-011, from its tile>/tools/02A-P1.2",
    expect:
      'Cassava Peeler for the Association Workshop, P1.2 Life Phase Analysis. In the first table "9. Storage / Idle" has the number 1: the mentor\'s question about the rainy season and Adwoa\'s "@Ing. Kojo Antwi in the association\'s workshop, on a raised floor." The bell has "Adwoa Nyarko mentioned you on P1.2, 9. Storage / Idle". The mentor can comment, reply, mention and resolve, here and under the sheet, and can type in no sheet.',
  },
  {
    screen: "The association's team (RDP-389)",
    loginAs: ADWOA,
    path: "/projects/<the id of IGA-2026-011, from its tile>/tools/02A-P1.2",
    expect:
      'The same row and thread. The bell has "New comment on P1.2, 9. Storage / Idle", which opens the row\'s panel. The Team page has Ing. Yaa Boakye as the supervisor and Ing. Kojo Antwi as the association mentor, and in the phase nobody has signed.',
  },
  {
    screen: "The same screens as the supervisor (RDP-378)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-007>/tools/02A-P1.1",
    expect:
      'The sheet\'s sample as plain text on all eight screens: nothing to type in and no Edit under the diagram. A comment can be written, and Abena finds "New comment on P1.1" in the bell, which opens it.',
  },
  {
    screen: "Problem & Bias Filter (RDP-395)",
    loginAs: AMA_OSEI,
    path: "/projects/<the id of IGA-2026-018, from its tile>/tools/04A-P1.1",
    expect:
      'Cassava Flash-Drying Kinetics, P1.1 Problem & Bias Filter: PRB-01 to PRB-04 with Problems free of bias 4 of 4, then GAP-01 to GAP-04 with Gaps mapped 4 of 4. Bias Removed? of PRB-03 on No shows 3 of 4 at once. Linked Problem lists each problem by its ID and Underlying Need, and Target Phase P2 Field investigation to P7 Proof of concept. After PRB-03 is removed the others keep their IDs, GAP-03 says "PRB-03 is not one of the options", the counts are 3 of 3 and 3 of 4, and a new row is PRB-05. With two problems left, "Add at least 3 rows." is under the table. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
  },
  {
    screen: "Stakeholder & Context (RDP-395)",
    loginAs: AMA_OSEI,
    path: "/projects/<the id of IGA-2026-018>/tools/04A-P1.2",
    expect:
      "P1.2 Stakeholder & Context: STK-01 to STK-05 with Stakeholders aligned 5 of 5, BND-01 to BND-04 with Boundaries locked 4 of 4, and the drawing of the studied system, which opens again with Edit. Alignment of STK-03 on Pending shows 4 of 5 at once. A changed drawing is saved too, and is there after a reload. Check light, dark, the keyboard alone and 375px, where each row is a card.",
  },
  {
    screen: "Aims, Questions & Hypotheses (RDP-396)",
    loginAs: AMA_OSEI,
    path: "/projects/<the id of IGA-2026-018>/tools/04A-P1.3",
    expect:
      'P1.3 Aims, Questions & Hypotheses: the research aim, OBJ-01 to OBJ-04, all Yes under Traceable?, with Objectives traced 4 of 4, then RQ-01 to RQ-05 with Questions verified 5 of 5. RQ-05 traces to PRB-02. "Problems with no objective" and "Objectives with no question" both say None. With the Linked Problem of OBJ-04 emptied, Traceable? is No and RQ-04 traces to "-" at once, the counts are 3 of 4 and 4 of 5, and PRB-04 is listed as a problem with no objective. With three questions left, "Add at least 4 rows." is under the table. A problem added and saved on P1.1 can be picked here; with PRB-03 removed there, OBJ-03 says "PRB-03 is not one of the options". As supervisor.cl3@university.example there is nothing to type in but a comment. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
  },
  {
    screen: "Research Brief (RDP-396)",
    loginAs: AMA_OSEI,
    path: "/projects/<the id of IGA-2026-018>/tools/04A-P1.4",
    expect:
      'P1.4 Research Brief: CLR-01 to CLR-03 with Clarifications closed 3 of 3, then the Research problem definition brief, four rows nobody types in, all Passed, with Status in view on a laptop. CLR-02 on Open shows 2 of 3 and turns the last row to Failed at once. Updated In with No change needed beside a place says "Pick either the places or No change needed.", and the message goes once one of the two is taken off. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
  },
  {
    screen: "The checks of the first research phase (RDP-395)",
    loginAs: AMA_OSEI,
    path: "/projects/<the id of IGA-2026-018>/phases/04A",
    expect:
      'P1 Problem and questions, Open, RG-1, Target date 20 Jan 2027. Four screens with Nothing missing; CHK-01 Passed with "4 of 4 problems, 4 of 4 gaps", CHK-02 with "5 of 5 stakeholders, 4 of 4 boundaries", CHK-03 with "4 of 4 objectives, 5 of 5 questions" and CHK-04 with "3 of 3 closed"; REL-01 to REL-04 on Checked, and nobody signed. With PRB-03 on No, CHK-01 fails with "Not settled yet: PRB-03."; with BND-02 on Open, CHK-02 with "Not settled yet: BND-02."; with the Linked Problem of OBJ-04 emptied, CHK-03 with "Not settled yet: OBJ-04, RQ-04."; with CLR-02 on Open, CHK-04 with "Not settled yet: CLR-02." As ops@imhogen.example the address says "Page not found". Restore each answer, then Ama signs three times, as PL, DE and AN, and Submit for review works. After the supervisor approves it, the screens are locked and P2 Field investigation is open with its five screens, P2.1 to P2.5, all empty. Reset the database afterwards.',
  },
  {
    screen: "A first research phase approved without answers (RDP-395)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-012, from its tile>/phases/04A",
    expect:
      'P1 Problem and questions, Approved, RG-1. CHK-01 and CHK-02 have "-" under Found and under Result, since nothing was submitted.',
  },
  {
    screen: "The limits of a research project (RDP-395)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-018, from its tile>/limits",
    expect:
      'Minimum problems 3, Minimum stakeholders 4 and Minimum research questions 4, all At least and used in P1 Problem and questions, then Minimum calibrated instruments 4 and Minimum field readings 6, used in P2 Field investigation. Change with 0 or 4.5 says "Enter a whole number from 1 to 50." With Minimum stakeholders on 6, CHK-02 says "Only 5 of 6 stakeholders are complete." and P1.2 says "Add at least 6 rows." under its first table. With Minimum research questions on 6, CHK-03 says "Only 5 of 6 research questions are complete." All four screens read as text, with nothing to type in, and take comments. Reset the database afterwards.',
  },
  {
    screen: "The checks and sign-off of a phase (RDP-374)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>/phases/02A",
    expect:
      'P1 Brief and specifications, Open, AG-1, Target date 18 Jan 2027. The panel first on the page has a full dial, "6 of 6 checks passed", and under What is missing one row, "3 signatures are missing", which leads to Sign-off. Eight screens with Nothing missing, six checks Passed (G-1.1 with 17 of 17, G-1.2 with 20 of 20, G-1.3 and G-1.4 with 0, G-1.5 with 7 of 7 steps and 5 of 5 cycles, G-1.6 with 32 of 32), REL-01 to REL-04 on Checked, and nobody signed. Submit for review is off, with that row beside it. Sign as Project Lead and as Design Lead; then, as cad.specialist@university.example, as Analysis & Simulation Engineer. Submit for review then works and the page says In review. Before submitting: emptying the Unit of DS-001 in Master Design Spec turns the signatures to "Changed since signed" and says "Incomplete: DS-001." The phase of Concepts says "Opens when P1 is approved", and who must act. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "Phases to review (RDP-374)",
    loginAs: SUPERVISOR,
    path: "/reviews",
    expect:
      'The menu has Phases to review with 4 after it, in the group Work. "4 waiting": two phases, one change request and one thesis. Phases has Cassava Grater with Interlocked Hopper, IGA-2026-007, P1 with AG-1, 2 working days on the day the database was seeded, Abena Darkoa, 18 Jan 2027 and Review, then Solar Cabinet Dryer for Cassava Chips, IGA-2026-012. Decided has the phases that were decided, such as four rows of IGA-2026-008: P1 Approved, P1 Change approved, P2 Approved and P1 Approved. There is no part Checked after a change until a team answers. A row opens the phase from anywhere on it. As design.lead@university.example and as ops@imhogen.example the address says "Page not found".',
  },
  {
    screen: "Decide a phase (RDP-374)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-007>/phases/02A",
    expect:
      'In review, with "Waits for your decision", who submitted it, and a bar over the lower edge of the page with "6 of 6 checks passed", Send back and Approve, the one white button. Three signatures are Approved. Its screens open with nothing to type in. Send back with no comment says "Say what needs changing." With one it leads to Phases to review, where it is under Decided; for Abena the phase says Sent back, the comment is above each screen and in the bell, and nobody has signed. Approve asks "Approve P1 Brief and specifications?", locks the eight screens, says Issued four times and opens Concepts. As ops@imhogen.example the address says "Page not found". Reset the database afterwards.',
  },
  {
    screen: "Meeting minutes (RDP-403)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>/tools/02A-P1.6",
    expect:
      'Minutes, after Limits in the menu of every page of the project, opens a panel from the right on P1 Brief and specifications, with "Ad-Hoc Workshop Session — Bearing Housing Tolerance Check", Draft and 1 open task. Opened, that one shows 2 of 3 present, 66.7%, Quorum met, 2 topics, 30 min, Complete, PRK-01 and ACT-01, and "?minutes=" is in the address. Another 20 minutes for a topic of 15 says "The agenda takes 35 minutes, but the meeting lasts 30." New minutes with Blank page makes one: with three rows of working notes, removing PAD-02 leaves PAD-01 and PAD-03, and the next is PAD-04. Linked Ref finds "DS-014" by its ID or its words, and the name opens Master Design Spec. What was typed in the sheet behind the panel is still there after Escape, and Minutes opens the same minutes again. The same draft in two browsers: the second save says "Someone else saved these minutes. Reload to see their changes." Delete draft asks first. On IGA-2026-007, whose P1 is in review, New minutes is there too. As ops@imhogen.example the same address says "Page not found". Check light, dark, the keyboard alone and 375px, where the panel fills the screen, and All minutes and the cross stay in view. Reset the database afterwards.',
  },
  {
    screen: "The forms of the minutes (RDP-404)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>",
    expect:
      'Minutes, then New minutes, lists six forms with Stakeholder & Problem Discovery ticked, and Create opens the draft. "Stakeholder Discovery — Cassava Processing Cooperative" shows 3 of 4 present, 75.0%, Quorum met, 4 topics, 60 min and Complete. A time of 20 in place of 15 says "The agenda takes 65 minutes, but the meeting lasts 60." A topic of two letters says "Enter at least 3 characters." Removing DSC-02 changes no other ID, and the next row is DSC-05. In a new kick-off, Issue ID finds PD-201 by its number or a word of its title and lists no PR or RD number, and Assigned Role takes several. On IGA-2026-001, still in setup, student.lead@university.example has Kick-Off ticked from the page Calendar and Discovery from any other. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "The supervisor signs off a defense (RDP-404)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-007>/phases/02A",
    expect:
      "P1 is in review, so New minutes has Technical & Stage-Gate Review ticked. In a new Lecturer Critique & Defense, Supervisor Sign-Off is a list that starts on Pending. For cad.specialist@university.example the same column is the ring and word alone. When Abena changes the question or the response of an approved row, its sign-off goes back to Pending at once, and no other does. The phase stays In review whatever is picked. Reset the database afterwards.",
  },
  {
    screen: "Final minutes, and their approval (RDP-405)",
    loginAs: "visiting.lecturer@university.example",
    path: "/projects/<the id of IGA-2026-009, from its tile>",
    expect:
      'The bell has "Minutes wait for your approval: AG-1 Review of the Slicer Specification", which opens them as text, with Finalized, Approve, Add correction and Export PDF at the top and Signed off at the foot, where the supervisor is Pending. Approve says "ACT-01 has high priority and is still open." Once test.engineer@university.example picks Resolved for ACT-01, it works, and the bell line is read. The PDF has the watermark and says Finalized. As design.lead@university.example, Finalize on "Stakeholder Discovery — Cassava Processing Cooperative" of IGA-2026-006 asks first; with a required cell emptied it says "Fill in what is marked first." and the cell says "Required". As mentor@millworks.example, the huddle of IGA-2026-011 has no Finalize. On IGA-2026-007, "AG-1 Technical Gate Review" is Approved: cad.specialist@university.example has no Add correction, supervisor.cl3@university.example has, and its PDF has no watermark. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "The tasks of a project's minutes (RDP-405)",
    loginAs: "test.engineer@university.example",
    path: "/projects/<the id of IGA-2026-009, from its tile>",
    expect:
      "Minutes, then Tasks at the top of the panel, lists ACT-01 and ACT-02 under the totals: 2 Total Items, 0 Resolved Items, 0.0%, 1 Open High Actions and 0 Open Parking Lot. Mine shows only the person's own. A status saves as it is picked, the totals follow, and a resolved item leaves the list until Show is All. The title at the end of a task opens the minutes, and All tasks leads back.",
  },
  {
    screen: "Review minutes before a phase is approved (RDP-406)",
    loginAs: AKOSUA,
    path: "/projects/<the id of IGA-2026-009, from its tile>/phases/02A",
    expect:
      'Beside the screens, first, is Review minutes: Technical & Stage-Gate Review, the link to "AG-1 Review of the Slicer Specification" with its date (which opens the panel), Missing in red, and "ACT-01 of AG-1 Review of the Slicer Specification has high priority and is still open." In the bar at the foot Approve is off, with the reason beside it as a link to the minutes, and Send back works. Once test.engineer@university.example sets ACT-01 to Resolved, the box says Ready and Approve works; the approved phase still shows which minutes it was based on. On IGA-2026-007 as supervisor.cl3@university.example, P1 shows no Review minutes box and can be approved as before. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "Approval setting on Limits (RDP-406)",
    loginAs: AKOSUA,
    path: "/projects/<the id of IGA-2026-009, from its tile>/limits",
    expect:
      'Under Limits of this project is the box Approval: "Finished review minutes before a phase is approved", Required, "Every project in Slicer Team 2026", the date and Dr. Akosua Tetteh, and Change. Change opens "Stop requiring review minutes?" with "This applies to every project in Slicer Team 2026." and Why, sent to the teams; submitting with a reason sets it to Not required, takes the box off P1, and tells test.engineer@university.example in the bell. As test.engineer@university.example, who owns the workspace, there is no Change while it is Required, and Change opens "Require finished review minutes?" while it is Not required. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "The mentor writes minutes (RDP-403)",
    loginAs: MENTOR,
    path: "/projects/<the id of IGA-2026-011, from its tile>",
    expect:
      "Minutes in the menu has the mentor's own huddle, with Adwoa Nyarko At Risk and an open parked topic, which saves as it is typed. New minutes starts another, with the mentor as the note taker. The mentor can still type in no sheet.",
  },
  {
    screen: "The limits of a project (RDP-374)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-006>/limits",
    expect:
      'Budget cap 4,200 GHS, Maximum dry mass 65 kg, Minimum safety factor 2.0 and Minimum Believe score 0.80, each with Change; the budget cap is used in P2 Concepts, P3 Layout and calculations and P5 Parts list and drawings, the mass in P3 and P5, the safety factor in P3, and the Believe score in P2. A Believe score of 0.5 says "Enter a number from 0.60 to 1." Change asks for Value and Why: "none" says "Enter a number above 0." and an empty Why "Say why, so the team knows." After a budget cap of 4,000 Esi finds "Budget cap is now GHS 4,000" in the bell. As design.lead@university.example there is no Change. Reset the database afterwards.',
  },
  {
    screen: "A changed phase, and a request that waits (RDP-375)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008, from its tile>/phases/02A",
    expect:
      'P1 Brief and specifications, Approved, with Version 2 beside it, and no Request a change. Right under the first panel, Change requested: "The workshop can only bend sheets up to 1,000 mm.", P1.6 Master Design Spec, DS-014, 1 working day before the database was seeded, by Nana Yaa Serwaa, and Withdraw request. At the end, Changes has two rows: this one, Waiting, and "The mill in Techiman needs 180 kg/hr, not 150 kg/hr." with P1.1 Design Brief and DS-014 under it, Approved, "Version 2 approved". Withdraw request asks first; then the row says Withdrawn and Request a change is back. Sending it empty says "Say what needs to change, and why." and "Pick at least one screen." The project page says Version 2 in its table Phases. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "Change requests to decide (RDP-375)",
    loginAs: SUPERVISOR,
    path: "/reviews",
    expect:
      'Change requests, under Phases, has Cassava Grater with Dust Cover, IGA-2026-008, P1 with AG-1, the reason, 1 working day on the day the database was seeded, Nana Yaa Serwaa and Review, which opens the phase. There, Reject with no reason says "Say why, so the team knows." With one it leads back here, where the request is under Decided as Change rejected, and Nana Yaa finds the reason in the bell. Approve asks "Reopen P1 Brief and specifications?" and leads back here too. Reset the database afterwards.',
  },
  {
    screen: "Working on a change (RDP-375)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008>/tools/02A-P1.6",
    expect:
      'First approve the request as supervisor.cl3@university.example. Then, as Nana Yaa: "Open for a change" and the reason above the specifications, which can be typed in, with the same IDs as before. Change the Target Value of DS-014 from 1200 to 1000. The phase says Open for a change, nobody has signed and REL-01 to REL-04 are on Not checked. Set all four to Checked, sign three times and submit. Approved again it says Version 3, and nothing new opens. Sent back instead, it says Sent back, with the comment above its screens in place of the note. Meanwhile the phase of Layout and calculations says "P1 is open for a change. It must be approved again first." Reset the database afterwards.',
  },
  {
    screen: "Teams and supervisors, as a contact (RDP-380)",
    loginAs: AKUA,
    path: "/supervisors/teams",
    expect:
      'Teams in the menu, after Waiting list. IGA-2026-009 is first: Kojo Antwi, Dr. Akosua Tetteh, "P1, 6 working days" with an orange light on the day the database was seeded, In place, Replace. Then IGA-2026-007 with 2 working days, IGA-2026-012 with "P5, 1 working day", and the others with "-". Replace and invite on the empty dialog says "Choose a reason.", "Say what happened." and "Choose the new supervisor." On IGA-2026-007 "Does not answer" is off, with "After 5 working days". Someone else with student.lead@university.example is refused: "This person cannot supervise. Their email, phone or account matches a student in Academy." An email of another domain asks for "This person is on the department\'s staff". Does not answer, a text and Dr. K. Mensah-Bonsu: the row says "Waiting for Dr. K. Mensah-Bonsu to accept" with the date, and Choose someone else. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
  },
  {
    screen: "Teams and supervisors, as IMHOGEN staff (RDP-380)",
    loginAs: AMA,
    path: "/supervisors/teams",
    expect:
      'The same projects, and IGA-2026-011 of the association. Nobody chosen here joins a list, and no email asks about the department\'s staff. "slicer" in the search leaves IGA-2026-009, and "nothing" says "No teams match the search". As student.lead@university.example the address says "Page not found".',
  },
  {
    screen: "The supervisor who was replaced (RDP-380)",
    loginAs: AKOSUA,
    path: "/reviews",
    expect:
      'Before: Cassava Slicer for Cooperatives, P1, 6 working days. After Prof. Akua Sarpong replaced her: "Page not found", the same at the project\'s address, and "You no longer supervise Cassava Slicer for Cooperatives" as the one unread line in the bell.',
  },
  {
    screen: "The team after a replacement (RDP-380)",
    loginAs: KOJO,
    path: "/projects/<the id of IGA-2026-009, from its tile>/team",
    expect:
      "Dr. K. Mensah-Bonsu, Pending, with Send again and neither Invite someone else nor Withdraw. Under it Earlier supervisors has Dr. Akosua Tetteh, From and To, and no reason. P1 is still In review.",
  },
  {
    screen: "The new supervisor answers (RDP-380)",
    loginAs: SUPERVISOR,
    path: "/invitations",
    expect:
      'After Prof. Akua Sarpong chose Dr. K. Mensah-Bonsu: Accept opens Phases to review, where IGA-2026-009 waits with the day it was first submitted; once test.engineer@university.example sets ACT-01 to Resolved, approving it opens P2. Decline instead: the row on Teams says "Dr. K. Mensah-Bonsu declined" in red with None as the supervisor, and Prof. Akua Sarpong finds it in the bell and can choose someone else. Reset the database afterwards.',
  },
  {
    screen: "Asking for a replacement (RDP-381)",
    loginAs: KOJO,
    path: "/projects/<the id of IGA-2026-009, from its tile>/team",
    expect:
      'Under Supervisor, Ask for a replacement. Send request on the empty dialog says "Choose a reason." and "Say what happened."; a name without an email says "Enter both the name and the email." Does not answer can be picked, as P1 has waited 6 working days on the day the database was seeded. With a text, Dr. K. Mensah-Bonsu and supervisor.cl3@university.example, the box shows Replacement asked: Does not answer, Kojo Antwi with the date, "The department contact", the text and who was suggested, with Suggest someone and Withdraw request. On IGA-2026-006 as its student no phase waits: Does not answer is off, with "No phase is waiting" under the list. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "Supervisors to replace, as a contact (RDP-381)",
    loginAs: AKUA,
    path: "/supervisors",
    expect:
      'First ask as test.engineer@university.example. Then "2 waiting", 2 after Waiting list in the menu, and Supervisors to replace has IGA-2026-009: Dr. Akosua Tetteh, Does not answer with the text under it, Kojo Antwi, Today. Teams says "Replacement asked". Replace starts on the reason, the text and Dr. K. Mensah-Bonsu; sending it invites them, and Decided says "Replaced by Dr. K. Mensah-Bonsu". Refuse with no reason says "Say why, so the team knows what to do."; with one, Decided says "Not replaced" in red with the reason, and Kojo Antwi reads it on the Team page and in the bell. Before anyone asks the box says "Nobody to replace".',
  },
  {
    screen: "Supervisors to replace, as IMHOGEN staff (RDP-381)",
    loginAs: AMA,
    path: "/supervisors",
    expect:
      'After the same request: Supervisors to replace has IGA-2026-009 with "The contact" under With, and the number stays 3, as it does not wait for IMHOGEN. Replace and Refuse are there all the same.',
  },
  {
    screen: "The supervisor of a team that asked (RDP-381)",
    loginAs: AKOSUA,
    path: "/projects/<the id of IGA-2026-009, from its tile>/team",
    expect:
      'After the same request: the bell holds "The team asked for another supervisor for Cassava Slicer for Cooperatives" with "Does not answer", and the box shows the same without the text or who was suggested. Approving P1 (after test.engineer@university.example sets ACT-01 to Resolved) or sending it back takes the request off the waiting list. Ask to stop asks "Stop supervising Cassava Slicer for Cooperatives?" with one optional field; her request then takes the place of the team\'s, and the waiting list has it with no Refuse. Withdraw request takes it off.',
  },
  {
    screen: "Reminded of a phase that waits (RDP-382)",
    loginAs: AKOSUA,
    path: "/",
    expect:
      'Once the job waiting-reminder-run has run, on a working day after 9:00, the bell holds "P1 of Cassava Slicer for Cooperatives has waited 6 working days", 6 on the day the database was seeded and more later. It opens the phase page. Running the job again adds nothing. How to run it is in docs/DEPLOYMENT/_.md, Academy\'s scheduled job.',
  },
  {
    screen: "The team may ask for a replacement (RDP-382)",
    loginAs: KOJO,
    path: "/",
    expect:
      'After the same run the bell holds "P1 of Cassava Slicer for Cooperatives has waited 6 working days" with "You can ask for a replacement of the supervisor" under it, once. It opens the Team page, where Ask for a replacement is. In its dialog the reasons are Does not answer, Has left, Asked to stop.',
  },
  {
    screen:
      "No answer from the chosen supervisor, on the waiting list (RDP-382)",
    loginAs: AKUA,
    path: "/supervisors",
    expect:
      'First replace Dr. Akosua Tetteh with Dr. K. Mensah-Bonsu on Teams, and let 5 working days pass with the job running: or set waiting_since of the open row in supervisor_replacements a week back and run the job. Then Supervisors to replace has IGA-2026-009: None, "No answer from Dr. K. Mensah-Bonsu" in red, Asked by "-", Today, and only Choose someone else. The bell holds "No answer from Dr. K. Mensah-Bonsu about Cassava Slicer for Cooperatives". Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "No answer from the chosen supervisor, on Teams (RDP-382)",
    loginAs: AMA,
    path: "/supervisors/teams",
    expect:
      'After the same: IGA-2026-009 is first, with Dr. K. Mensah-Bonsu still as the supervisor, "No answer from Dr. K. Mensah-Bonsu" in red and Choose someone else. If supervisor.cl3@university.example then accepts at /invitations, it says In place.',
  },
  {
    screen: "No answer from the chosen supervisor, for the team (RDP-382)",
    loginAs: KOJO,
    path: "/projects/<the id of IGA-2026-009, from its tile>/team",
    expect:
      'After the same: under Supervisor, "New supervisor needed" says "No answer from Dr. K. Mensah-Bonsu" in red, with whom it waits for and who was suggested. Suggest someone is there, and neither Withdraw request nor Invite someone else.',
  },
  {
    screen: "An earlier version of a phase (RDP-376)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008, from its tile>/phases/02A",
    expect:
      'Under Changes, Earlier versions has one row: 1, when Dr. K. Mensah-Bonsu approved it, when it was replaced, and Open version 1. It opens "P1 Brief and specifications, version 1" at /versions/1, with Locked as a ring and its word and the day it was approved under the title, a link back to the phase, eight screens, six checks and four signatures, and no button. Under the project, /phases/02A/versions/2 and /versions/9 say "Page not found". As ops@imhogen.example so does /versions/1. Check light, dark, the keyboard alone and 375px.',
  },
  {
    screen: "A screen of an earlier version (RDP-376)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008>/tools/02A-P1.1?version=1",
    expect:
      '"Version 1, approved" with the date above the sheet, Primary Objective with >=150 kg/hr as text, no comments and nothing to type in. Back to version 1 leads to the version. Without ?version=1 it says >=180 kg/hr. With ?version=2 it says "Page not found", and as ops@imhogen.example with any.',
  },
  {
    screen: "Put the approved version back (RDP-376)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-008>/phases/02A",
    expect:
      'Approve the request that waits, and open the phase again. No row of Screens says that anything changed since version 2, and Earlier versions lists 2 and 1. As test.lead@university.example, empty the Unit of DS-001 in Master Design Spec: its row says "Changed since version 2 Master design specification", G-1.3 says "Incomplete: DS-001.", and there is no button to put a version back. As the supervisor again, Put version 2 back with no reason says "Say why, so the team knows." With one, the page says Approved, Version 2, the three old signatures are back, Changes says "Version 2 put back" with the reason, and only version 1 is listed. Nana Yaa finds "P1 is back to version 2" with the reason in the bell, and the Unit is kg/hr. A requirement added during the change is gone, and its ID is not given to the next one. Reset the database afterwards.',
  },
  {
    screen: "A phase that used data which changed (RDP-377)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008, from its tile>/phases/02B",
    expect:
      'The project page has "Data changed" in orange beside P2 Concepts and on no other phase. P2 Concepts, Approved, has the box Data that changed above Screens: P1 Brief and specifications, version 2, with the date; P1.1 Design Brief: Primary Objective, with >=180 kg/hr over "Was:" and >=150 kg/hr; P3a TrfP & Operators; To check; and No change needed. Sent empty, it says "Say what you checked." With an answer the status is Waiting for the supervisor, the answer has the name and the date, and the phase stays Approved. The bell has "P2 used data that changed in P1". As ops@imhogen.example the address says "Page not found". Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "The note on a screen that used it (RDP-377)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008>/tools/02B-P3a",
    expect:
      'Above the sheet, "Primary Objective changed in P1" with >=180 kg/hr over "Was:" and >=150 kg/hr. The sheet is locked, and its own Primary Objective still says >=150 kg/hr. The note is gone once the supervisor agrees.',
  },
  {
    screen: "Agree or ask again (RDP-377)",
    loginAs: SUPERVISOR,
    path: "/reviews",
    expect:
      'First answer No change needed as test.lead@university.example. Then Checked after a change, under Change requests, has IGA-2026-008, P2 with AG-2, P1.1 Design Brief: Primary Objective, the answer, Today, and Review; the number under the title and the one in the menu are both 4. Review opens the phase, with Agree and Ask again. Ask again with no text says "Say what the team should look at." With one it leads back here, the row is gone, and for Nana Yaa the status is To check again with the comment under Asked again. After a new answer, Agree asks "P2 Concepts still holds?"; then the chip on the project page and the note on TrfP & Operators are gone, and P2 has the box Checked after a change with Agreed. Reset the database afterwards.',
  },
  {
    screen: "TrfP & Operators (RDP-383)",
    loginAs: EFUA_DARKO,
    path: "/projects/<the id of IGA-2026-010, from its tile>/tools/02B-P3a",
    expect:
      'Concepts in the menu holds Checks and sign-off, TrfP & Operators, Function Structure, Morph Matrix, Concept Synthesis, Believe & Pugh and Organ & Topology. The screen has the Primary Objective of the design brief, which nobody can type in, four fixed operands, seven stages and a drawing. Emptying AEnv and IS of Energy says "Fill in the environment, the information system or both." Removing SID-03 leaves the other IDs and picks, such as SID-06 under Prev SID of SID-07, and "SID-03 is not one of the options" is under Next SID of SID-02 and Prev SID of SID-04, and on Function Structure under FID-05 and FID-14. A list never offers the row itself. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
  },
  {
    screen: "Function Structure (RDP-383)",
    loginAs: EFUA_DARKO,
    path: "/projects/<the id of IGA-2026-010>/tools/02B-P3b",
    expect:
      '14 functions and 6 evoked functions, 20 in all, each name with its first word in bold, OK under Verb + Noun and Mapped under Status, and a drawing. Evoked Ref has EFID-02 beside FID-02 and FID-08 and "-" beside FID-03. A function renamed to "Tubers" says "Add a verb and a noun" at once. FID-03 picked as a parent of EFID-05 shows EFID-05 beside FID-03. A stage added on TrfP & Operators is in the list of Linked SID. Reset the database afterwards.',
  },
  {
    screen: "Morph Matrix (RDP-383)",
    loginAs: EFUA_DARKO,
    path: "/projects/<the id of IGA-2026-010>/tools/02B-P4.1",
    expect:
      'Eight rows, each with four options lettered A to D and "3 or more" under Coverage; "Functions not in any row" has FID-01, and Total weight is 100.0%. With 5 in place of the last 7 it is 98.0% at once, with "The weights total 98.0%. They must total 100%." under the table, and the draft still saves. Add option adds E. With two options left the row says "Add options" and "Add at least 3 options." FID-06 in a second row says "FID-06 is already in another row." Reset the database afterwards.',
  },
  {
    screen: "Concept Synthesis (RDP-384)",
    loginAs: EFUA_DARKO,
    path: "/projects/<the id of IGA-2026-010>/tools/02B-P4.2",
    expect:
      'Three concepts with their paths: C1 Pass, C2 Conditional with DS-002 under Fixed Specs Not Met, C3 "Fail: GHS 4,600 over the budget cap"; under them a pick for each row of the Morph Matrix and concept, and one drawing. A cost of 5,000 turns C1 to "Fail: GHS 200 over the budget cap" at once; Believe & Pugh then has C2 as the winner, and G-2.5 names DS-002. Add row adds C4, empty in the path and on Believe & Pugh. Removing C2 leaves the picks and scores of the others. With an option renamed on Morph Matrix its pick says "C1: the option for MR-01 changed. Choose again." On a phone C1, C2 and C3 are buttons that show one concept at a time. As supervisor.cl3@university.example there is nothing to type in. On IGA-2026-008, as test.lead@university.example, C2 fails by GHS 100, and a budget cap of 3,000 changes nothing on its approved P2. Reset the database afterwards.',
  },
  {
    screen: "Believe & Pugh (RDP-384)",
    loginAs: EFUA_DARKO,
    path: "/projects/<the id of IGA-2026-010>/tools/02B-P4.3",
    expect:
      'Averages 0.831, 0.628 and 0.665, totals 4.79, 3.82 and 3.59, C1 as Winner under Result, four risks and Open risks 1. A changed score changes its weighted value, the total and the result at once. With the scores of C1 given to C2 too, the box says "C1 and C2 have the same total." An emptied Evidence says "Say what the confidence is based on.", but not in a row where every Confidence is below 0.80. A box takes only numbers of its range. Reset the database afterwards.',
  },
  {
    screen: "Organ & Topology (RDP-383)",
    loginAs: EFUA_DARKO,
    path: "/projects/<the id of IGA-2026-010>/tools/02B-P4.4-4.5",
    expect:
      'Winning concept is "C1 Modular Dual-Drum Abrasive Peeler + Perforated Grater". Eight organs, all on Yes under Frozen?, Organ groups 8 and Frozen "8 of 8", "Functions not in any organ" with None, and two drawings. A function taken out of its organ is listed there at once. A new row starts on No. Reset the database afterwards.',
  },
  {
    screen: "The checks of the second phase (RDP-384)",
    loginAs: EFUA_DARKO,
    path: "/projects/<the id of IGA-2026-010>/phases/02B",
    expect:
      'P2 Concepts, Open, with nothing missing on its six screens, Checked on its four release rows and nobody signed. Only G-2.7 fails, with "Still open: RSK-C4." Once that risk is Closed on Believe & Pugh, Efua signs as PL, DE and AN and Submit for review works; Approve as the supervisor locks the phase and opens P3. G-2.1 found "4 of 4 operands, 5 of 5 operators, 7 stages", G-2.2 "14 functions, 6 evoked", G-2.3 "100.0%, 8 of 8 rows", G-2.4 "3 concepts, 2 viable", G-2.5 "C1, Believe 0.831, Pugh 4.79" and G-2.6 "8 of 8", all Passed. With ORG-05 on No, G-2.6 says "Not frozen: ORG-05." With SID-03 removed, G-2.2 says "Not ready: FID-05, FID-14." As supervisor.cl3@university.example the six screens have nothing to type in, and take a comment. As ops@imhogen.example the address says "Page not found".',
  },
  {
    screen: "A bad result to decide, in the queue (RDP-385)",
    loginAs: SUPERVISOR,
    path: "/reviews",
    expect:
      'Under Phases, IGA-2026-012, Solar Cabinet Dryer for Cassava Chips, has "Not enough evidence" as a muted line under P5 Feasibility and RG-5, 1 working day on the day the database was seeded, Kwesi Appiah and Review. Under Decided, IGA-2026-013 reads "Thesis only". Check light, dark and 375px, where a row has its project first and Review last.',
  },
  {
    screen: "Open only the thesis (RDP-385)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-012>/phases/04E",
    expect:
      'P5 Feasibility, In review. The box Result is first: "Not enough evidence" and "Insufficient Evidence to Conclude", which opens P5.4 Risk & Go-No-Go. The buttons are Send back, Open thesis only and Approve. Open thesis on the empty dialog says "Say what has run out." and "Say why, so the team knows."; each goes as soon as it is right. With Budget and a reason it leads to Phases to review. Then P5 says "Approved, thesis only" with Decision, Used up, Why, Decided and Linked projects Blocked; P6 and P7 say Skipped, P8 is Open, and the project page has the chip Thesis only. Kwesi finds "P5 is approved for the thesis only. P8 is open" with the reason in the bell. After a reset, Approve on the same phase opens P6 instead, and nothing is skipped. As student.lead@university.example the address says "Page not found". Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "A thesis-only pass, as the team reads it (RDP-385)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-013, from its tile>/phases/04E",
    expect:
      'P5 Feasibility, "Approved, thesis only". Result: The idea is not feasible, Not Currently Feasible, Thesis only, "The numbers are clear. Write it up.", the date and Dr. K. Mensah-Bonsu, and Linked projects: Blocked with "P5 ended with a thesis-only pass, so this project cannot feed a linked project." Request a change is there. The project page has the chip Thesis only; its table Phases says "Approved, thesis only" for P5, Skipped for P6 and P7 and Open for P8. The tile on Your projects says "P8 Open".',
  },
  {
    screen: "A skipped phase (RDP-385)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-013>/phases/04F",
    expect:
      'P6 Experiments, Skipped, with only the box Skipped: "The idea is not feasible" and a link to P5 Feasibility. In the menu its screens are greyed. No button, no checks, no release list and no sign-off. /tools/04F-P6.4 under the project leads back to the project.',
  },
  {
    screen: "From skipped to open again (RDP-385)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-013>/phases/04E",
    expect:
      'Request a change to P5.1, P5.3 and P5.4 and approve it as supervisor.cl3@university.example: P5 says "Open for a change", and Linked projects is still Blocked. As the supervisor, set CAPEX ceiling to 265000 on Limits. As Kwesi, set REQ-02, REQ-04 and REQ-05 to Met on P5.1, set OPS-02 and OPS-03 to Verified on P5.3, and set Feasibility Verdict to Feasible on P5.4: the box Result goes. Set the four release rows to Checked, sign three times and submit, and approve it as the supervisor. P6 opens, P7 says "Not open yet", the chip Thesis only is gone, and the bell says "P5 is approved again. P6 is open. This project can feed a linked project again". P8 stays Open, with "P6 is not approved yet." and "P7 is not approved yet." above its boxes. Set to Not Currently Feasible instead, the supervisor has no Approve, only Send back and Open thesis only. Reset the database afterwards.',
  },
  {
    screen: "Failed tests, explained by the team (RDP-386)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-016, from its tile>/phases/02F",
    expect:
      'P6 Prototype and tests, Open, target date 14 Dec 2026. Of the ten checks, G-6.8 failed with "Not passed: TST-06." and G-6.9 with "Not closed: ECO-P6-01.", and the other eight passed. All five release rows are Checked. Under Checks, the box Failed tests: "Thesis-only pass possible from 14 Dec 2026", then TST-06 20-Hr Washdown & Hopper Seal, Performance, "At most 0 drops/min", "4 drops/min", both texts and Explain. Submit for review is off, and so is Submit for a thesis-only pass until PL, CA and TE have signed. Then it asks "Submit P6 Prototype and tests for a thesis-only pass?", and the page says In review with the box Result, "Tests still fail" and "1 failed, 0 not run". As ops@imhogen.example the address says "Page not found". Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "Test vs Spec & ECO, with one failed test (RDP-438)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-016>/tools/02F-P6.3",
    expect:
      'Power-on says "Cleared for powered test". 6 tests (TST-01 to TST-06): five Pass and TST-06 on Fail, its row in red. Passed "5 of 6", Pass rate "83.3%", Failed 1, Not run 0, and the drawing Test rig and trial photos. First sign the phase. 168 for TST-02 is Pass and 149.9 is Fail at once, and nobody can pick Pass. TST-04 on 3.4: its row under Failed tests on the phase page says "Must pass" in red twice and has no Explain. TST-04 on Performance says "A test of a safety specification is a safety test." TST-01 on Not run: its row there says "Not run" and "Missing" twice, and Explain with nothing typed says "Say why it failed, or why it was not run." and "Say what should be done next." On P6.2, FIT-02 on Fail: G-6.6 fails, both submit buttons are off, the signatures say "Changed since signed", and here the results cannot be typed in. Reset the database afterwards.',
  },
  {
    screen: "Change orders and re-tests, under the tests (RDP-439)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-016>/tools/02F-P6.3",
    expect:
      'Between the tests and the drawing, 3 change orders: ECO-P6-01 with "Pending re-test", ECO-P6-02 with "Passed (FIT-01)" and ECO-P6-03 with "Passed (FIT-04)". Change order totals: Closed change orders "2 of 3" and Open change orders 1. ECO-P6-01 on Yes under Tested Again After the Change? shows "Failed (TST-06)", and on Closed "Test again, and pass, before this is closed." With CAD Rev B? on Pending it says "The CAD must show this change before it is closed." Another name for TST-06 shows on hover over its pick. DEV-02 removed on P6.2 leaves "DEV-02 is not one of the options" at ECO-P6-02. As supervisor.cl3@university.example there is nothing to type in, and each change order takes comments. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
  },
  {
    screen: "The gate of the sixth phase, with change orders (RDP-439)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-016>/phases/02F",
    expect:
      'Ten checks. G-6.9 Failed ("1 open", "Not closed: ECO-P6-01.") and G-6.10 Passed ("2 of 2"). With ECO-P6-01 removed on P6.3, G-6.9 says "No change order for: TST-06." With ECO-P6-02 on Open, G-6.10 says "Not closed: ECO-P6-02." and no pass can be asked for. With Measured Result of TST-06 on 0, and ECO-P6-01 tested again and Closed, all ten pass; after PL, CA and TE have signed, Submit for review works, and once supervisor.cl3@university.example approves, P7 is open. Five release rows, REL-01 to REL-05, and what PL, CA and TE each sign for. Reset the database afterwards.',
  },
  {
    screen: "Open only the thesis after failed tests (RDP-386)",
    loginAs: SUPERVISOR,
    path: "/reviews",
    expect:
      'First sign and submit P6 of IGA-2026-016 for a thesis-only pass as research.lead@university.example. The row has "For a thesis-only pass" under P6 Prototype and tests. Its page has Send back and Open thesis only, and no Approve. After Open thesis with a reason, P6 says "Approved, thesis only" and keeps the box Failed tests, Linked projects says Blocked, and /phases/02G, now Open, starts with the box Limitations and future work with TST-06. Then request a change as Kwesi and approve it here, set Measured Result of TST-06 to 0, ECO-P6-01 to tested again and Closed, all five release rows to Checked, sign, Submit for review and approve: P6 says Approved, Version 2, the limitations, the chip Thesis only and Blocked are gone, and the bell says "This project can feed a linked project again". Version 1 under Earlier versions still has its failed test. Reset the database afterwards.',
  },
  {
    screen: "Export PDF of an approved screen (RDP-387)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008>/tools/02A-P1.6",
    expect:
      'Export PDF at the right of the top bar downloads "P1.6 Master Design Spec - Cassava Grater with Dust Cover.pdf", also with the keyboard alone. Its pages lie on their side and say "Approved, version 2", with DS-001 to DS-021, the totals, CNF-01 to CNF-03 and the words behind each picked ID. A pale IMHOGEN ACADEMY FREE runs across every page. P1.1 Design Brief stands, shows the context diagram and says >=180 kg/hr. With ?version=1 the button gives a file ending in " - version 1.pdf", which says "Version 1, approved" with its date and >=150 kg/hr. Check light, dark and 375px.',
  },
  {
    screen: "Export PDF on Capstone Pro (RDP-387)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006>/tools/02A-P1.1",
    expect:
      'The PDF of each screen says Draft and has no watermark. As ops@imhogen.example the address of the button says "Page not found", and signed out it leads to Sign in.',
  },
  {
    screen: "Export PDF as the supervisor (RDP-387)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-007>/tools/02A-P1.1",
    expect:
      "The PDF says In review and has no watermark. That of IGA-2026-008 has the watermark: the plan of the team's workspace decides, not who downloads.",
  },
  {
    screen: "Export PDF after a thesis-only pass (RDP-387)",
    loginAs: KWESI,
    path: "/projects/<the id of IGA-2026-013>/tools/04E-P5.4",
    expect:
      'P5.4 Risk & Go-No-Go. The PDF says "Approved, thesis only, version 1".',
  },
  {
    screen: "Export data of an approved screen (RDP-388)",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008>/tools/02A-P1.6",
    expect:
      'Export data, right after Export PDF, downloads "P1.6 Master Design Spec - Cassava Grater with Dust Cover.json", also with the keyboard alone. Its phase is approved, version 2. The payload has 21 specifications, DS-001 as "At least" with the number 150, and worked_out has Complete for each. Downloaded twice, only exported_at differs. P1.1 Design Brief says >=180 kg/hr and names the two files of its context diagram; with ?version=1 the file ends in " - version 1.json", says version 1 and >=150 kg/hr, and has another sha256_hash. Check light, dark and 375px.',
  },
  {
    screen: "Export data on Capstone Pro (RDP-388)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006>/tools/02A-P1.1",
    expect:
      'The same kind of file, with state "open" and version null. A screen nobody started has no button. As ops@imhogen.example the address of the button says "Page not found", and signed out it leads to Sign in.',
  },
  {
    screen: "Export data as the supervisor (RDP-388)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-007>/tools/02A-P1.1",
    expect: 'The file has state "in_review" and version null.',
  },
  {
    screen: "Linked projects (RDP-391)",
    loginAs: EFUA,
    path: "/projects/<the id of IGA-2026-014, from its tile>/linked",
    expect:
      'Linked projects in the menu, after Limits. "0 of 3 started", and the table Results: EQ-02 Abrasive Drum Peeler (Food-Grade), EQ-05 Automated Hydraulic Dewatering Press and EQ-07 Pneumatic Flash Dryer Column (18 m), each with its duty, Product design, P4 Equipment and utilities, Waiting and Start. The bell has "3 results can start a linked project", which opens it. After one is started: "1 of 3 started", EQ-02 says Started with its title, its ID and Setting up, the other two are off, and above the table stands "Academy Free allows 1 active project, and 1 linked machine project beside each process project." After closing the new project early all three are Waiting again. A product design project that was not started from another has no such link, and its address /linked says "Page not found". Check light, dark, the keyboard alone and 375px, where each row is a card.',
  },
  {
    screen: "Start a linked project (RDP-391)",
    loginAs: EFUA,
    path: "/projects/<the id of IGA-2026-014>/linked/EQ-02",
    expect:
      'The project form with the title, the problem statement, Final-Year Capstone and University course at Mechanical, KNUST filled in, both dates empty, and the route as text. People has Efua Ansah, ticked and fixed, Mawuli Tetteh, ticked, and Dr. K. Mensah-Bonsu. Create project says "Pick a date after today." and "Enter 8 to 32 weeks." With both it opens the new project: Project form and Team are Done, and Supervisor says "Has not accepted yet". Its Project form shows the route as text. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "Added to a linked project (RDP-391)",
    loginAs: MAWULI,
    path: "/",
    expect:
      'After Efua started EQ-02: the bell says "You were added to Abrasive Drum Peeler (Food-Grade)" and opens it, and Your projects has its tile. Linked projects of HQCF Cassava Flour Line has "-" under Start in every row.',
  },
  {
    screen: "The supervisor of a linked project (RDP-391)",
    loginAs: SUPERVISOR,
    path: "/invitations",
    expect:
      "After Efua started EQ-02: Abrasive Drum Peeler (Food-Grade) is here and can be accepted. As department.contact@university.example the waiting list has no new request, and Decided has the new project with the day of the earlier confirmation.",
  },
  {
    screen: "What a project was started from (RDP-392)",
    loginAs: MAWULI,
    path: "/projects/<the id of Abrasive Drum Peeler (Food-Grade), from its tile>/linked",
    expect:
      'The Overview says "Linked to IGA-2026-017" beside IGA-2026-019, which opens this page; Linked projects is in the menu too. Started from has Gari Processing Line as a link, with its ID, EQ-02 Abrasive Drum Peeler (Food-Grade), "P4 Equipment and utilities, Version 1" and the day, by Mawuli Tetteh. Then "P4 changed after this project started. It is now version 2." and What it brought, 14 facts: Length has 1800 mm and, under Now, 1600 mm, every other row "-". There is no table Results. As supervisor.cl3@university.example it reads the same, with nothing to type in. IGA-2026-006 has no such link in its menu. Check light, dark, the keyboard alone and 375px, where each row is a card.',
  },
  {
    screen: "A first phase that starts from a result (RDP-392)",
    loginAs: MAWULI,
    path: "/projects/<the id of Abrasive Drum Peeler (Food-Grade)>/tools/02A-P1.4",
    expect:
      'P1.4 System Reqs, Not started: six filled rows, the first "Meet the design duty: 1,150 kg/hr; <2% peel residue.", F, "From IGA-2026-017, EQ-02", then six empty ones. tools/02A-P1.1 has the background, the problem statement and every status on Draft, and tools/02A-P1.6 six filled rows, the first Maximum machine length, At most, 1800, mm, then twelve empty ones, all "TBD or gap". Reloading leaves all three Not started. Picking one System Element saves the rows as SR-001 to SR-006, which can then be picked under Source Req on P1.6. A removed row stays away after a reload. G-1.3 on the phase page fails. As supervisor.cl3@university.example each says "Not started yet" until it is saved. Reset the database afterwards.',
  },
  {
    screen: "The machines of an approved line (RDP-391)",
    loginAs: EFUA,
    path: "/projects/<the id of IGA-2026-014>/tools/03D-P4.1",
    expect:
      "P4.1 Equipment Schedule, Locked: EQ-01 to EQ-10 of the sheet as text. The rows on Custom (Route to AC-PD) are the results of Linked projects.",
  },
  {
    screen: "Capacity Basis (RDP-417)",
    loginAs: AKUA_MENSIMAH,
    path: "/projects/<the id of IGA-2026-020, from its tile>/tools/03B-P2.1",
    expect:
      "P2.1 Capacity Basis, in the menu under Capacity and bottleneck: 480, 30, 1200 and 500, then Net Available Time 450, System Takt Time 25 and Takt Rate 2.4. WS-01 to WS-05, with WS-03 and WS-05 in red, Over takt, and Totals with Longest effective cycle 48 min, WS-05 and Downtime included 5 of 5. A throughput of 900 shows a takt of 33.33 at once. Setup and downtime of WS-04 on 0 show Downtime missing. Check light, dark, the keyboard alone and 375px, where each row is a card. As supervisor.cl3@university.example there is nothing to type in but a comment. Reset the database afterwards.",
  },
  {
    screen: "Time Study & OEE (RDP-417)",
    loginAs: AKUA_MENSIMAH,
    path: "/projects/<the id of IGA-2026-020>/tools/03B-P2.2",
    expect:
      "P2.2 Time Study & OEE: five trials for each station, with WS-03 in red, High variance; the OEE of each; Lowest station OEE 27.4%, WS-04, Average OEE 36.3% and Below target; LIM-01 to LIM-03. Trial 3 of WS-05 on 41 shows a mean of 35 at once, and P2.1 then a run of 35 and a cycle of 49. An ideal cycle of 42 for WS-05 says Performance is 103.4%, above 100%. A station added on P2.1 has an empty row in both tables; after WS-02 is removed there, LIM-03 says WS-02 is not one of the options. Reset the database afterwards.",
  },
  {
    screen: "Takt vs Cycle & TOC (RDP-418)",
    loginAs: AKUA_MENSIMAH,
    path: "/projects/<the id of IGA-2026-020, from its tile>/tools/03B-P2.3",
    expect:
      'P2.3 Takt vs Cycle & TOC: WS-01 to WS-05 with WS-03 (140%, 2 - Secondary) and WS-05 (192%, 1 - Primary) in red, Bottleneck (over takt), and the chart right under it with five bars (WS-03 and WS-05 red) and a dashed line at Takt Time 25. Four findings TOC-01 to TOC-04, Totals with Primary bottleneck WS-05 Hydraulic Press Dewatering, Findings verified 4 of 4 and Potential gain 720 kg/hr, and a drawing on Visual evidence. Changing TOC-02 to Primary Bottleneck shows "WS-05 has the longest effective cycle, so WS-03 is not the primary bottleneck." at once; changing Unplanned DT of WS-03 to 20 on P2.1 makes WS-03 1 - Primary with a cycle of 50 after reload. Export PDF includes the chart. Check light, dark, keyboard alone and 375px. Reset the database afterwards.',
  },
  {
    screen: "Constraint Report (RDP-418)",
    loginAs: AKUA_MENSIMAH,
    path: "/projects/<the id of IGA-2026-020>/tools/03B-P2.4",
    expect:
      'P2.4 Constraint Report: read-only Capacity & bottleneck executive summary (SUM-01 to SUM-05, all Passed, with 25 min, 48 min, 533.3 kg/hr, 27.4% and 720 kg/hr vs 666.7 kg/hr), then four actions ACT-01 to ACT-04 with Totals showing Findings with an action 4 of 4 and Custom machines 1. Custom Machine takes text only when Routing Target is Custom machine (AC-PD). Changing TOC-02 gain to 100 on P2.3 makes SUM-05 show 580 kg/hr and "Below what the line needs", still Passed. Check light, dark, keyboard alone and 375px. As supervisor.cl3@university.example there is nothing to type in.',
  },
  {
    screen:
      "The checks, limits and linked project of Capacity and bottleneck (RDP-418)",
    loginAs: SUPERVISOR,
    path: "/projects/<the id of IGA-2026-020>/phases/03B",
    expect:
      "CHK-01 to CHK-05 Passed, CHK-02 with Lowest OEE is below the target of 65%. REL-01 to REL-05 on Checked, and nobody signed. As Akua, signing for PL, DE and AN and submitting lets the supervisor approve, which locks P2, opens P6 and lists ACT-02 Abrasive Drum Peeler on Linked projects (/projects/<id>/linked) ready to start as a Product design project. Reset the database afterwards.",
  },
  {
    screen: "The command menu (RDP-425)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>/tools/02A-P1.1",
    expect:
      'Search is first in the menu, ruled off, with "Ctrl K" or "⌘K" at its end. Ctrl+K, Cmd+K or Search opens a dialog with the cursor in the search box: This screen with Export PDF and Export data, Actions, the screens of the phase that opened last, and Pages. "p1.6" and Enter opens P1.6 Master Design Spec, and "P16" finds it too; text typed right before is there after going back. With the connection cut it asks "Your latest changes are not saved yet. Leave anyway?", and Stay keeps the text and the cursor. "iso12100" opens the panel Standards and methods on ISO 12100, and its way back leads to the list. "bearing" finds Ad-Hoc Workshop Session — Bearing Housing Tolerance Check, Draft, which opens in the minutes panel. "pdf p1.1" downloads what Export PDF does. A screen of a phase that has not opened is greyed, "Not open yet", and cannot be picked. "zzzz" says "Nothing fits. Try other words." Escape gives the cursor back. While the minutes panel, the dialog of a text cell or the drawing canvas is open the keys do nothing. At 375px Menu has Search first, without the keys. Check light, dark and the keyboard alone.',
  },
  {
    screen: "The command menu, for a supervisor (RDP-425)",
    loginAs: SUPERVISOR,
    path: "/reviews",
    expect:
      "Ctrl+K, then part of a team's project title or its ID, such as 2026-006, opens that project.",
  },
  {
    screen: "The command menu, for IMHOGEN staff (RDP-425)",
    loginAs: AMA,
    path: "/supervisors",
    expect:
      "Ctrl+K has Open standards and methods, Waiting list, Teams and Departments and associations, no minutes and no screens. On /sign-in, /welcome and /demo there is no menu and no Search.",
  },
  {
    screen: "Standards and methods (RDP-390)",
    loginAs: ESI,
    path: "/",
    expect:
      'At the foot of the menu, ruled off above the name, the button Standards and methods: here, on a project\'s Overview and on a screen of a phase. It opens a panel from the right with the focus in the search box, "31 entries", and two groups, Standards with 17 and Methods with 14, each row marked Placeholder. "iso12100" leaves one row. It opens ISO 12100 with Standard, what it is used for and "The text for this entry is not written yet." All standards and methods leads back to that row. "zzz" says "Nothing fits this search", and Clear search brings back all 31. Show on Methods leaves 14, and pressing it again changes nothing. Escape, the cross or a click beside it closes the panel, with the focus on the button. Opened again, also from another page, it is as it was left, until the page is loaded again. At 375px the button is last in Menu, which closes as the panel fills the screen. Check light, dark and the keyboard alone.',
  },
  {
    screen: "Standards and methods over a sheet (RDP-390)",
    loginAs: ESI,
    path: "/projects/<the id of IGA-2026-006, from its tile>/tools/02A-P1.1",
    expect:
      "Type in a field and open Standards and methods at once. Search and close it: the text is still there and is saved, and the address and the place on the page are the same. With the panel open, the browser's Back closes it and shows the earlier page.",
  },
  {
    screen: "Standards and methods, for a supervisor (RDP-390)",
    loginAs: SUPERVISOR,
    path: "/",
    expect:
      "The same button and the same 31 entries. So it is for department.contact@university.example and ops@imhogen.example. It is not on /sign-in or /welcome.",
  },
  {
    screen: "A workspace's own page",
    loginAs: OWNER,
    path: "/w/<the id of Agro Machines Studio 2026>",
    expect:
      "Your projects, those of this workspace first, each with its dial, its route and ID, the roles, and its state as a ring with its word.",
  },
  {
    screen: "Start a project",
    loginAs: OWNER,
    path: "/w/<the id of Agro Machines Studio 2026>/projects/new",
    expect:
      "New project with the project form, empty, and Create project at the foot. The way back leads to Your projects.",
  },
  {
    screen: "Completeness check, as a page",
    loginAs: DZIFA,
    path: "/projects/<the id of Cassava Slicer with Guarded Blade>/phases/02A/completeness",
    expect:
      "Completeness check with Missing answers and Worth a look. Each row opens the place it names. The way back leads to the phase.",
  },
  {
    screen: "Version 1 of a phase, as a page",
    loginAs: NANA_YAA,
    path: "/projects/<the id of IGA-2026-008>/phases/02A/versions/1",
    expect:
      "P1 Brief and specifications, version 1, with Locked as a ring and its word and the day it was approved under the title, its screens with the ring of what is locked, its checks and its signatures, and no button.",
  },
  {
    screen: "One meeting, as a page",
    loginAs: SELASI,
    path: "/projects/<the id of IGA-2026-464>/meetings/<the id of Lab visit, feed trials>",
    expect:
      "The title of the meeting with Planned as a ring and its word, then Delete, Change and Confirm meeting, the facts, the agenda and the four people.",
  },
  {
    screen: "Emails, as a page",
    loginAs: EFUA_LAMPTEY,
    path: "/projects/<the id of Palm Kernel Sheller with Hopper>/emails",
    expect:
      "Emails with New email, then the drafts and what was sent, each with its ring and its word.",
  },
  {
    screen: "One email, as a page",
    loginAs: EFUA_LAMPTEY,
    path: "/projects/<the id of Palm Kernel Sheller with Hopper>/emails/<the id of Request to visit Asante Palm Oil Mill>",
    expect:
      "The email with its state as a ring and its word, who gets it, and its text.",
  },
  {
    screen: "A screen of a project that is shared",
    loginAs: CLIENT,
    path: "/shared/<the id of Cassava Grater for Akuafo Foods>/tools/02A-P1.1",
    expect:
      "P1.1 Design Brief as text, with its state, its version and the project in the head, Export PDF, and nothing to type in.",
  },
  {
    screen: "One voucher",
    loginAs: FINANCE,
    path: "/finance/vouchers/<the id of K7QW-4MZT-9RXA>",
    expect:
      "Mechanical, KNUST with Active as a ring and its word, the code with Copy, how many teams are left, and Stop voucher.",
  },
  {
    screen: "The practice page of a payment",
    loginAs: AFIA,
    path: "/practice-payment/sample-<the id of IGA-2026-447>-1",
    expect:
      "Practice payment with the amount, the project and the reference, and one button for each answer Paystack could give. Do not press one: the payment was counted long ago.",
  },
]

// With those of the samples that have a file of their own.
export const previews: Preview[] = [
  ...screens,
  ...samples.flatMap((sample) => sample.previews),
]
