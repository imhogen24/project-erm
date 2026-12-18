import type { Role } from "@/db/schema"
import { DEV_LOCKED, DEV_UNLOCKED } from "@/server/workflow/dev-unlocked"

import { loginFor, staffWith } from "./seed-data/people"
import {
  ACCEPTED_AS_IS_PROJECT,
  CURRENT_TOOL,
  INVOICE_APPROVED_PROJECT,
  INVOICE_DRAFTED_PROJECT,
  INVOICE_SENT_BACK_PROJECT,
  INVOICE_SENT_PROJECT,
  BANK_WAITING_PROJECT,
  BANK_FEE_PROJECT,
  HALF_PAID_PROJECT,
  RECEIPT_SENT_PROJECT,
  ADVANCE_OVERDUE_PROJECT,
  UNBLOCK_SUBMITTED_PROJECT,
  UNBLOCK_APPROVED_PROJECT,
  ENGINEER_BOOKED_PROJECT,
  DIAGRAM_SUBMITTED_PROJECT,
  OPERATIONS_SUBMITTED_PROJECT,
  DRAWING_SUBMITTED_PROJECT,
  FUNCTIONS_SUBMITTED_PROJECT,
  EVOKED_SUBMITTED_PROJECT,
  FUNCTION_DIAGRAM_SUBMITTED_PROJECT,
  MATRIX_SUBMITTED_PROJECT,
  EVOKED_MATRIX_SUBMITTED_PROJECT,
  CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
  EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT,
  BELIEVE_SUBMITTED_PROJECT,
  TOPOLOGY_SKIPPED_PROJECT,
  TOPOLOGY_SUBMITTED_PROJECT,
  ICONIC_SUBMITTED_PROJECT,
  ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT,
  CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT,
  CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT,
  CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT,
  PRELIMINARY_LAYOUT_SUBMITTED_PROJECT,
  DEFINITIVE_LAYOUT_SUBMITTED_PROJECT,
  PART_SPECIFICATION_SUBMITTED_PROJECT,
  CAD_PART_LIST_SUBMITTED_PROJECT,
  ASSEMBLY_TREE_SUBMITTED_PROJECT,
  EDDMS_HUB_SUBMITTED_PROJECT,
  STANDARD_COMPONENTS_SUBMITTED_PROJECT,
  MASTER_MODEL_SUBMITTED_PROJECT,
  DRAFTING_EXECUTION_SUBMITTED_PROJECT,
  FINAL_QA_SUBMITTED_PROJECT,
  DELIVERY_SENT_PROJECT,
  PRESENTATION_SENT_PROJECT,
  MINUTES_SIGNED_PROJECT,
  FEEDBACK_SIGNED_PROJECT,
  REVISION_LOG_SIGNED_PROJECT,
  SCOPE_ASSESSMENT_SUBMITTED_PROJECT,
  REVISION_TICKETS_SIGNED_PROJECT,
  REVISED_TDP_SIGNED_PROJECT,
  REVISION_QA_SENT_BACK_PROJECT,
  REVISION_QA_SUBMITTED_PROJECT,
  ACCEPTANCE_SENT_PROJECT,
  ACCEPTANCE_REVISIONS_PROJECT,
  PHASE_CLOSED_PROJECT,
  BOM_SUBMITTED_PROJECT,
  OVERDUE_LOGGED_PROJECT,
  OVERDUE_SUBMITTED_PROJECT,
  OVERDUE_HALTED_PROJECT,
  PAPER_SIGNED_PROJECT,
  NEEDS_TEAM,
  TRIGGER_APPROVED_PROJECT,
  TRIGGER_WAITING_PROJECT,
  currentToolFor,
  approverOf,
  client,
  testProjectName,
  toolProjectName,
  writerOf,
} from "./seed-data/projects"

const fillIn = toolProjectName("Tier_1", "open")

const approve = toolProjectName("Tier_1", "submitted")

const approved = toolProjectName("Tier_1", "locked")

const tier3Tool = currentToolFor("Tier_3")

const tools =
  tier3Tool === CURRENT_TOOL ? CURRENT_TOOL : `${CURRENT_TOOL} and ${tier3Tool}`

const writer = writerOf(CURRENT_TOOL)

const approver = approverOf(CURRENT_TOOL)

// Each screen built so far, and how to see it. The issue that builds a screen
// adds its line here, then runs `bun run accounts:doc`, so
// docs/TEST_ACCOUNTS/_.md always says who to log in as, where to go, and what
// should be there.
export type Preview = {
  screen: string
  loginAs: Role
  // Someone other than the first person with the role, when the screen is on
  // a project that person is not on.
  email?: string
  path: (projectId: string) => string
  expect: string
}

export const previews: Preview[] = [
  {
    screen: `${tools}, being built, from every role's side`,
    loginAs: writer,
    path: () => "/",
    expect: `Your projects starts with three for ${CURRENT_TOOL} on Tier 1 and three for ${tier3Tool} on Tier 3: 1 Fill in (${writer}) has every tool before it locked and the tool open and empty for the ${writer}, ${loginFor(writer)}. 2 Approve (${approver}) has it submitted and waiting for the ${approver}, ${loginFor(approver)}, with Approve and Send back. 3 Approved has it locked. Everyone is on every one of them, so log in as any role (om@, pm@, le@, he@, qa@ ... @imhogen.test) to see what that role reads, and as the client, ${client.email}, to see what they get. Every password is password.`,
  },
  {
    screen: "D1.16 handoff meeting minutes, as the LE",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D1.16`,
    expect: `On ${fillIn}: 1.0 has Meeting Date and Meeting Time to choose; Reference Request ID, Lead Engineer (Handing Off), Contract Admin (Receiving), Project/Client Name and Project Value (GHS), D1.15's budget total, are the system's. 2.0: Reference Document with View, which opens D1.15 Project Brief & Draft Budget as a PDF in a panel from the right while you stay on D1.16; Scope Summary to write; Payment Terms Agreed starts from D1.15's payment schedules. 3.0: Scope Exclusion, Timeline Risk and Financial Risk locked in place, each with its source (D1.13, D1.11, D1.15) and a directive to write; Add row for more. 4.0: the three checklist tasks with their assignees and a Pending / Done status. Sign Engineering Release and submit. On the Tier 3 projects the value is T3.D1.15a's total and View opens T3.D1.15a T3 Drafting SOW & Quote.`,
  },
  {
    screen: "D1.16 approval, as the PM",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D1.16`,
    expect: `On ${approve}: the LE's minutes, read only, with Sign on Contracting Acceptance, then Approve and Send back. Approving locks it, which closes Workbook 1. On ${approved} it reads locked. The OM, CA, HE and IT/Admin read it; the client does not see it.`,
  },
  {
    screen: "D2.1 standard contract template, as the CA (RDP-161)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.1`,
    expect: `On ${approved}, where D1.16 is locked, D2.1 is open. 1.0 starts filled in and can be changed: Last Legal Review Date is today, Reviewed By is the project's PM (${staffWith("PM").name}), Governing Jurisdiction Ghana, Default Currency GHS. 2.0: type 40 in Payable upon Execution (%). The table lists the sheet's eight clauses, SN 2.1 to 2.8, each with a padlock: their category and text cannot be changed or removed, only Status (Active / Archived). Clause 2.1 names ${client.organisation}, and 2.3 reads the total sum of GHS 94,400.00 as follows: 40% upon execution, following what you typed. Add row gives a row numbered 2.9 with Status Active and a bin to remove it; fill in its category and text. 3.0: Appendix A (D1.15), B (D1.13), C (D1.11) and D (the stored SLA PDF) each have View, which opens the PDF beside the sheet. Press Submit (there is no approver): it says Submitted and locked, and D2.1 reads Locked with Request a change. The PM, HE and IT/Admin read it without editing; the OM and the client do not see it. ${DEV_LOCKED} (Tier 1) and (Tier 3) have it locked with sample clauses, and Export PDF shows the filled-in clauses.`,
  },
  {
    screen: "D2.2 initial draft contract, as the CA (RDP-164)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.2`,
    expect: `${DEV_LOCKED} (Tier 1) has D2.2 locked with sample values, so it opens for the CA again once the PM sends it back from D2.3 (below), and on ${DEV_UNLOCKED} (Tier 1) it is open empty. As it starts on a project with D2.1 locked and nothing saved: 1.0: Drafted By and Date of Initial Draft say Filled in when D2.2 is submitted; Assigned Project Manager is ${staffWith("PM").name}, Project/Client Name names the project and ${client.organisation}, Overall Project Value is GHS 94,400.00, and Reference Hand-off (D1.16) has View. 2.0 starts filled in and can be changed: Client Legal Entity Name ${client.organisation}, Primary Client Signatory ${client.name}, Total Contract Value GHS 94,400.00, Project Duration 8 weeks. 3.0 Payment Schedule 1 starts as D1.15's 40% at Contract Signing, 60% at Handover, 4.0 Phase 1 as 1 week, and the rows D1.15 has nothing for start empty. 5.0 Phase 1 reads D1.15's key deliverables with a padlock; Phases 2 and 3 read —. Every Source Reference shows the tool (D1.3 or D1.15) with View, which opens its PDF beside the sheet (D1.3 says Not started on the Dev projects, which have no D1.3). Each table has Add row: the new row gets the next SN (2.5, 3.4 ...), a bin, and no source; the sheet's rows have no bin. 6.0 has Scope Exclusion, Timeline Risk and Financial Risk to write a clause for; 7.0's notes show the sheet's hints. Choose No in Ready for PM Review and press Submit: it is refused with Answer Yes once the draft is ready for the PM's review. Answer both Yes, choose Attached or Missing for each appendix, press Sign on Contract Admin Signature and Submit: it says Submitted and locked, Drafted By is you and both dates are today, with Request a change at the foot. The PM, the FO, the HE and the CR read it without editing, and its Views still open; the OM and the client do not see it.`,
  },
  {
    screen: "T3.D2.2a drafting contract mapping, signed in turn (RDP-165)",
    loginAs: "OM",
    path: (id) => `/projects/${id}/tools/T3.D2.2a`,
    expect: `${DEV_LOCKED} (Tier 3) has T3.D2.2a locked, signed by the FO, the PM and the client, so it opens for the OM again once the PM sends it back from D2.3 (below); on ${DEV_UNLOCKED} (Tier 3) it is open empty, and a Tier 1 project shows D2.2 and never T3.D2.2a. 1.0 has two rows with a Check One radio each: Standard Release (IMHOGEN retains Native CAD; Client gets PDF/STEP) with its fee fixed at 0 and a padlock, and Full IP Transfer (Client buys Native Source Files (CAD Assets)) with a Fee (GHS) to type. Picking one lets go of the other, and pressing the picked one again lets go of it; there is no Add row. Below it, D2.1 Standard contract template (Boilerplate clauses) lists the two waiver lines, read only, and a second box of the same title names the signers: Project Manager ${staffWith("PM").name}, Finance Officer ${staffWith("FO").name} and Client Signatory ${client.name}, each Date saying Filled in when that person signs, then the three signature boxes with no Sign for the OM. Press Submit for approval with nothing picked: Pick one option. Pick Full IP Transfer with no fee: Required for the option picked. Type a fee (or pick Standard Release) and submit. Then log in as the FO, ${loginFor("FO")}, and press Sign on Finance Officer Signature; the PM, ${loginFor("PM")}, gets a bell note and signs Project Manager Signature, which approves it (there is no Approve button, only Send back) and reads Approved. The client, ${client.email}, sees T3.D2.2a is waiting for your signature on the project's card on Your projects and in the bell, opens it and signs Client Signatory Signature: it reads Locked, with each name and date filled in. Nobody can sign out of turn, the FO and the client cannot change 1.0, and the LE, AE, CA, HE and CR read it.`,
  },
  {
    screen: "D2.3 PM review draft, as the PM (RDP-166)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D2.3`,
    expect: `${DEV_LOCKED} (Tier 1) and (Tier 3) have D2.3 and D2.4 locked as Approved and D2.5 as Approved for Client Transmission, with sample answers, D2.6 locked and D2.7 locked as Requested Negotiation, D2.8 locked, D2.9 locked as Terms Agreed, D2.10 locked, D2.11 locked as signed in the app, D2.12 and D2.13 locked, so D2.14 is open for the CA. D2.3 opens for the PM again only after D2.5 holds the draft for revision (see D2.5 below) and the CA locks the revised D2.2 (on Tier 3, once the revised T3.D2.2a is signed by the FO, the PM and the client) (below); on ${DEV_UNLOCKED} (Tier 1) it is open empty. As it starts on a project with D2.2 locked and nothing saved: 1.0: Assigned Project Manager is ${staffWith("PM").name}, Date Received for Review is the day D2.2 locked, Project / Client Name names the project and ${client.organisation}, Reference Draft shows D2.2 Initial Draft Contract with View, which opens its PDF beside the sheet, and Date Review Completed says Filled in when D2.3 is submitted. 2.0 starts on Engineering Design, Physical Fabrication, Technical Documentation and Excluded Scope / Boundary Limits, 3.0 on the three phases and Overall Delivery Date, and 4.0 on D1.15's client dependency (Client Engineering Decision ...); every starting value can be changed, the hints read e.g. Section 2.1, Are boundaries tight enough? and e.g. 14 Days, and Add row gives the next SN (2.5, 3.5, 4.2) with a bin. Choose Approved in Operational Verification Status: Next Step Directive reads Proceed to Finance Review (D2.4); choose Revisions Required: it reads Return to Contract Admin for Edits. With Revisions Required, answer each row's Status, Workshop Feasible? and Adequately Protected?, press Sign on PM Signature and Submit: D2.3 reads Locked. Log in as the CA, ${loginFor("CA")}: the bell says D2.2 was sent back to you, and D2.2 is a draft again with the reason D2.3 sent it back: Revisions Required, its signature cleared and Iteration still 1. Sign and submit it: D2.2 locks as Iteration 2, and the PM's bell says D2.3 is open again; D2.3 is a draft with the PM's answers kept and the signature cleared. Choose Approved, sign and submit: D2.3 locks as Iteration 2. On a Tier 3 project D2.3 opens after T3.D2.2a: Reference Draft shows T3.D2.2a T3 Drafting Contract Mapping and 4.0 starts on one empty row; Revisions Required reopens T3.D2.2a for the OM, ${loginFor("OM")}, which the FO, the PM and the client sign again. The FO, the CA, the HE and the CR read D2.3 without editing; the OM and the client do not see it.`,
  },
  {
    screen: "D2.4 finance review draft, as the FO (RDP-183)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D2.4`,
    expect: `${DEV_LOCKED} (Tier 1) and (Tier 3) have D2.4 locked as Approved and D2.5 as Approved for Client Transmission, with sample answers, D2.6 locked and D2.7 locked as Requested Negotiation, D2.8 locked, D2.9 locked as Terms Agreed, D2.10 locked, D2.11 locked as signed in the app, D2.12 and D2.13 locked, so D2.14 is open for the CA. D2.4 opens for the FO again only after D2.5 holds the draft for revision, the CA locks the revised D2.2 and the PM approves D2.3 again (below), or after D2.4 sends the draft back itself. As it starts on a project with D2.3 locked as Approved and nothing saved: 1.0: Assigned Finance Officer is ${staffWith("FO").name}, Date Received for Review is the day D2.3 locked, Project / Client Name names the project and ${client.organisation}, Reference Draft shows D2.2 Initial Draft Contract and PM Review (D2.3 Edits) shows D2.3 PM Review Draft, each with View, which opens its PDF beside the sheet, and Date Review Completed says Filled in when D2.4 is submitted. 2.0 starts on Total Contract Value (GHS) matches D1.15?, Minimum institutional overhead is recovered? and Currency and Tax (e.g. VAT/WHT) clearly stated?; row 2.2's Contract Clause Ref reads Yes, D1.14's Minimum overhead met, with a padlock, and cannot be typed in. 3.0 starts on the four payment milestones and 4.0 on the three risk protections. Every starting text can be changed, the hints read e.g. Section 3.1, e.g. Section 3.3.1 and e.g. Section 8.1, the starting rows have no bin, and Add row gives the next SN (2.4, 3.5, 4.4) with a bin. Choose Approved in Commercial Verification Status: Next Step Directive reads Proceed to Executive Review (D2.5); choose Revisions Required: it reads Return to Contract Admin for Edits. With Revisions Required, answer each row's Status, Cash Flow Safe? and Adequately Protected?, press Sign on Finance Officer Signature and Submit: D2.4 reads Locked and Date and Date Review Completed are today. Log in as the CA, ${loginFor("CA")}: D2.2 is a draft again with the reason D2.4 sent it back: Revisions Required. Sign and submit it: D2.2 locks as Iteration 2, D2.3 opens for the PM, ${loginFor("PM")}, with the reason D2.2 was revised after D2.4 sent it back: review it again, and D2.4 stays locked. The PM signs and submits D2.3 with Approved: the FO's bell says D2.4 is open again, and D2.4 is a draft with the FO's answers kept and the signature cleared. On a Tier 3 project Reference Draft shows T3.D2.2a T3 Drafting Contract Mapping, and Revisions Required reopens T3.D2.2a for the OM, ${loginFor("OM")}. Approved opens D2.5 for the HE. The PM, the CA, the HE and the CR read D2.4 without editing; the OM and the client do not see it.`,
  },
  {
    screen: "D2.5 executive review draft, as the HE (RDP-184)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/D2.5`,
    expect: `${DEV_LOCKED} (Tier 1) and (Tier 3) have D2.5 locked as Approved for Client Transmission with sample answers, D2.6 locked and D2.7 locked as Requested Negotiation, D2.8 locked, D2.9 locked as Terms Agreed, D2.10 locked, D2.11 locked as signed in the app, D2.12 and D2.13 locked, so D2.14 is open for the CA; on ${DEV_UNLOCKED} (Tier 1) D2.5 is open empty. As it starts on a project with D2.4 locked as Approved and nothing saved: 1.0: Reviewing Executive is ${staffWith("HE").name}, Date Received for Review is the day D2.4 locked, Project / Client Name names the project and ${client.organisation}, Reference Draft shows D2.2 Initial Draft Contract and Finance Review (D2.4 Finance Approved) shows D2.4 Finance Review Draft, each with View, which opens its PDF beside the sheet, and Overall Project Value is D1.15's total, GHS 94,400.00. 2.0 starts on the three sign-off checkpoints (PM Operational Approval (D2.3) complete and attached? ...) and 3.0 on Technical & Scope, Operational, Commercial and Legal & IP Risk, each with its assessment question. Every starting text can be changed, the starting rows have no bin, and Add row gives the next SN (2.4, 3.5) with a bin. 4.0 asks whether the project aligns with the 2026 strategy (Yes / No), and the justification box shows the sheet's example as a hint. Choose each Executive Decision in turn: Next Step Directive reads Proceed to D2.6 (Lock Draft) and D2.7 (Client Transmittal), Project Closed, or Return to Contract Admin for Edits. With Hold for Revision, answer each row's Status and the strategy question, press Sign on Head of R&D / Ops Signature and Submit: D2.5 reads Locked and Date is today. Log in as the CA, ${loginFor("CA")}: D2.2 is a draft again with the reason D2.5 sent it back: Hold for Revision. Sign and submit it: D2.2 locks as Iteration 2 and only D2.3 opens, for the PM, ${loginFor("PM")}; D2.4 and D2.5 stay locked. The PM approves D2.3: D2.4 opens for the FO, ${loginFor("FO")}. The FO approves D2.4: the HE's bell says D2.5 is open again, with the answers kept and the signature cleared. Rejected locks D2.5 and closes the project, so nothing else can start on it. Approved for Client Transmission locks D2.5 and opens D2.6 for the CA. On a Tier 3 project Reference Draft shows T3.D2.2a T3 Drafting Contract Mapping and the value is T3.D1.15a's total. The PM, the FO, the CA and the CR read D2.5 without editing; the OM and the client do not see it.`,
  },
  {
    screen: "D2.6 internally approved draft, as the CA (RDP-185)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.6`,
    expect: `On Dev: Test D2.6 Internally Approved Draft (Tier 1), where D2.5 is locked as Approved for Client Transmission, D2.6 is open for the CA. 1.0: Lock Executed By (Admin), Date Locked and the 4.0 Date say Filled in when D2.6 is submitted, Executive Approval Ref shows D2.5 Executive Review Draft with View, which opens its PDF beside the sheet, and Project / Client Name names the project and ${client.organisation}. 2.0 lists Total Contract Value (GHS), Advance Payment %, Total Project Timeline and Warranty / Support SLA, which cannot be changed; Baseline Value starts on D2.2's GHS 94,400.00 and 8 weeks, and Advance Payment % and Warranty start empty with the hints e.g. 40% and e.g. 30 Days Post-Delivery. Absolute Limit starts empty with the sheet's hints (e.g. Absolute minimum 35% to cover initial BOM ...), and none on 2.1. Add row gives 2.5 with a bin. 3.0 lists the three archive tasks, each assigned to Contract Admin, which cannot be changed, with Status Pending / Done. Leave a task Pending or answer No to Baseline Locked and Ready for Transmittal (D2.7)? and press Submit: it is refused with Mark every task Done before locking the baseline or Answer Yes once the baseline is ready for transmittal. Mark every task Done, answer Yes, press Sign on Contract Admin Signature and Submit: it says Submitted and locked, Lock Executed By is you and the dates are today, and there is no Request a change, here or on the project page, because the baseline can never change. On Dev: Test D2.6 Internally Approved Draft (Tier 3) 2.1 starts on T3.D1.15a's total and Total Project Timeline starts empty. The PM, the FO, the HE and the CR read D2.6 without editing; the OM and the client do not see it.`,
  },
  {
    screen: "D2.7 client transmitted record, as the CA (RDP-186)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.7`,
    expect: `On ${testProjectName("Tier_1", "D2.7")}, where D2.6 is locked, D2.7 is open for the CA. 1.0: Sent To (Client Email) is ${client.email}, Subject Line reads IMHO GEN Engineering Services Agreement - followed by the project's name and cannot be typed in, Sent By, Date Sent and Time Sent say Filled in when the email is sent, File Attached shows D2.2 Initial Draft Contract with View, and Quote Expiry Date is 30 days from today. 2.0's script starts Dear ${client.organisation} and names the project, with the sheet's sentence cut short after supply chains. Send is greyed out with Send needs: choose whether to follow up after 3 days. Type an address in CC / BCC, pick Yes for the follow-up and press Send: it says Sent, Sent By is you, Date Sent and Time Sent are now, Follow-Up Date is 3 days on, and Link to Sent Email has Open, which shows the email as it went out: to, CC, subject, the script and the PDF's name. CC / BCC, Quote Expiry Date, the script and the follow-up now read as text; Initial Client Response stays a choice. Press Submit while it is Pending: it is refused with Record the client's reply before submitting. Choose Accepted as-is or Requested Negotiation and Submit: D2.7 locks. With the Inngest dev server running, three days after sending with the reply still Pending, the client is reminded and the CA's bell says so. On ${testProjectName("Tier_3", "D2.7")} File Attached shows T3.D2.2a T3 Drafting Contract Mapping. The PM, the CR and the client read D2.7 without editing; the OM does not see it.`,
  },
  {
    screen:
      "The client's emails: D1.4, D2.7, D2.8, D2.11, D3.6 and D3.9, as the client",
    loginAs: "Client",
    email: client.email,
    path: (id) => `/projects/${id}/tools/D1.4`,
    expect: `On ${DEV_LOCKED} (Tier 1), D1.4 reads as the email the client got, not the sheet: the subject (Acknowledgement of ... request) as a large heading, From ${staffWith("OM").name}, IMHOGEN with the date and time sent (6 Nov 2026, 10:00) on one line, a rule, then the message at reading size. There is no Sent To, CC / BCC, Delivery Status, "1.0 Dispatch metadata" or "2.0 Standard email template", no Delivered chip, and the top bar has no Prepared by / Checked by row. D2.7, D2.8 and D2.11 read the same way: D2.8 shows Proposed Date, Meeting Time, Platform and Meeting Link above the message, and D2.11 shows the Signature status tracker and signatures under it. On ${RECEIPT_SENT_PROJECT}, D3.6 shows Payment Due Date and the invoice PDF with View and Download, and D3.9 shows Receipt Number, Payment Method and Amount Received with the receipt and the invoice attached. An email not sent yet reads Not sent yet. Staff still see the full sheet. Light, dark and 375px wide all read cleanly.`,
  },
  {
    screen: "D2.8 negotiation meeting invite, as the CA (RDP-187)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.8`,
    expect: `On ${testProjectName("Tier_1", "D2.8")}, where D2.7 is locked with the client's reply Requested Negotiation, D2.8 is open for the CA. Project Request ID shows the project's request ID. 1.0's six fields start empty, with the hints e.g. Google Meet / HQ, e.g. Lead PM & Head of R&D and Type names; the time is Ghana time (GMT). 2.0: Reference Document shows D2.6 Internally Approved Draft with View, which opens its PDF beside the sheet, Client's Stated Concerns starts empty with the sheet's hint, and IMHOGEN Hard Limits starts on D2.6's limits, one line each, such as Advance Payment %: 35%. 3.0's script starts Dear ${client.organisation}, names the project, and still holds [Insert 1-2 words on their concern,e.g.,the delivery timeline] and [Proposed Date & Time]. 4.0: Calendar Invite Sent to Client? reads No and cannot be picked. Send calendar invite is greyed out with Send calendar invite needs: add the proposed date; add the meeting time; add the platform or location; replace [Insert 1-2 words ...] in the script. Pick a date and time ahead, type a platform, replace the concern bracket and press Send calendar invite: it says Invite sent, the script now reads the date and time (e.g. Tue, 1 Dec 2026, 10:00 GMT) and can no longer be typed in, and Calendar Invite Sent to Client? reads Yes. The client, ${client.email}, gets one email with the script and invite.ics, and the CA a copy (with no RESEND_API_KEY set, it is only recorded in the email log). Press it again: nothing new is sent. Change the time and press it again: an update to the same meeting goes, and the script reads the new time. Press Submit with any 4.0 answer No: it is refused with Answer Yes once the client has confirmed the meeting (and the others). Answer all Yes and Submit: it says Submitted and locked, and D2.8 reads Locked. Log in as the client, ${client.email}: D2.8 reads as the invite email they got (see the client's emails below), with no 2.0, and Export PDF has no 2.0 either. The PM, the LO and the CR read all of D2.8 without editing; the OM and the FO do not see it. On ${ACCEPTED_AS_IS_PROJECT}, where the client accepted the draft as it is, D2.8 never opens. ${testProjectName("Tier_3", "D2.8")} works the same on Tier 3.`,
  },
  {
    screen: "D2.9 negotiation meeting notes, as the CA (RDP-188)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.9`,
    expect: `On ${testProjectName("Tier_1", "D2.9")}, where D2.8 is locked, D2.9 is open for the CA. Project Request ID shows the project's request ID and Actual Date starts on D2.8's proposed date, 1 Dec 2026, and can be changed; Start / End Time shows the hint 00:00 to 00:00, and the two negotiator names start empty. 2.0 and 3.0 each start on one empty row with the sheet's examples as hints (e.g. Sec 3.1 - Total Value, e.g. Client Legal Team); Add row in 2.0 gives the next SN (2.2, 2.3) with a bin, and 3.0's rows can be added and removed. Date says Filled in when the Lead Negotiator signs. Press Submit with no Meeting Outcome, an empty 2.0 cell or no signature: it is refused. Fill a 2.0 row, choose Terms Agreed - Proceed to D2.10, press Sign on Lead Negotiator Signature (Date is today) and Submit: it says Submitted and locked. On ${testProjectName("Tier_3", "D2.9")}, choose Deadlock - Escalate instead: D2.9 locks and D2.8 is a draft again with the reason D2.9 sent it back: Deadlock - Escalate; the HE, ${loginFor("HE")}, and the PM, ${loginFor("PM")}, each see D2.8 is open again on their bell and get an email (with no RESEND_API_KEY set, it is only recorded in the email log). Submit D2.8 again: it locks as Iteration 2 and D2.9 opens again as a draft for the next meeting. Client Withdrawn locks D2.9 and closes the project, so nothing else can start on it. Log in as the client, ${client.email}: D2.9 shows 2.0 without IMHOGEN's Baseline Limit (From D2.6), and Export PDF leaves it out too. The PM, the HE and the CR read all of D2.9 without editing; the OM and the FO do not see it.`,
  },
  {
    screen: "D2.10 finalized contract, as the CA, and the FO to sign (RDP-189)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.10`,
    expect: `On ${testProjectName("Tier_1", "D2.10")}, where D2.9 is locked with Terms Agreed, D2.10 is open for the CA. 1.0: Project Request ID shows the project's request ID, Edited By and Date of Final Edit say Filled in when D2.10 is submitted, Reference Meeting Notes shows D2.9 Negotiation Meeting Notes with View, and Project / Client Name names the project and ${client.organisation}. 2.0 starts on D2.9's two agreed resolutions (Agreed to a discount down to the walk-away floor, IMHOGEN held firm at 7 weeks), each Pending, with the hints e.g. Section 3.1 and e.g. "Total Contract Value is GHS 164,825.00"; Add row gives 2.3 with a bin. 3.0 asks whether the new pricing recovers minimum overhead and has a Finance Rep signature the CA cannot press. 4.0 starts on the two export and naming tasks for the Contract Admin, each Pending, and they cannot be changed. Type in a 2.0 cell to start the record: the FO, ${loginFor("FO")}, gets a bell notice and an email that D2.10 is waiting for their signature (with no RESEND_API_KEY set, it is only recorded in the email log). Log in as the FO: D2.10 reads without editing, but Sign on Finance Rep works and shows the date. Any edit after signing clears both signatures, so the CA finishes 2.0, 4.0 and 5.0 before the FO signs. Back as the CA, press Submit while a 2.0 row or 4.0 task is Pending, 5.0 is No, or a signature is missing: it is refused. Mark everything Updated and Done, answer Yes, Sign and Submit: it says Submitted and locked, and Edited By and Date of Final Edit fill in. On ${ACCEPTED_AS_IS_PROJECT}, where the client accepted the draft as it is, D2.10 was locked straight after D2.7 with an empty 2.0 and no 3.0, without the FO (on a project of your own that skipped negotiation, it opens that way with Reference Meeting Notes saying Not started). ${testProjectName("Tier_3", "D2.10")} works the same on Tier 3. The PM, the FO, the HE, the CR and the client read D2.10 without editing; the OM does not see it.`,
  },
  {
    screen:
      "D2.11 pending signature contract, as the CA, then the client and the HE to sign (RDP-190)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.11`,
    expect: `On ${testProjectName("Tier_1", "D2.11")}, where D2.10 is locked, D2.11 is open for the CA. 1.0: Project Request ID shows the request ID, Routing Method starts on Digital Signature, Sent To (Client Signatory) shows the client contact's name and email, IMHOGEN Signatory shows ${staffWith("HE").name}, Head of Engineering, Date Dispatched and Link to Signature Platform say they fill in when it is sent, and Final Contract PDF has Upload (PDFs only). 2.0's script starts Dear ${client.organisation}, says You can click the link below to review and sign the document digitally, and ends with your name | IMHOGEN LTD. 3.0 shows ${client.name} as Client Representative and ${staffWith("HE").name} as IMHOGEN Representative, each Pending, and cannot be typed in; the Client Signature and IMHOGEN Signature below it have no Sign button yet. 4.0's question reads No; Action Taken shows the hint e.g. Called Client. Send is greyed out with Send needs: choose whether to remind the client; upload the final contract as a PDF. Pick Yes for Auto-Reminder, upload a PDF and press Send: it says Sent for signature, Date Dispatched is today, Link to Signature Platform has Open, and 1.0, 2.0 and the PDF read as text (the PDF still opens). The client, ${client.email}, gets one email with the PDF attached and the link (with no RESEND_API_KEY set, it is only recorded in the email log). Log in as the client: their bell says D2.11 is waiting for their signature; opening D2.11 fills 3.0's Date Viewed on their row; they read the email with the contract attached (View and Download), then the Signature status tracker, and can press Sign on Client Signature, but nothing else; their row reads Signed with today's date. Log in as the HE, ${loginFor("HE")}: the bell and an email say D2.11 is waiting for your signature; Date Viewed fills on the second row, and Sign on IMHOGEN Signature locks D2.11. Before the client signs, the HE has no Sign button. With the Inngest dev server running, the client is reminded every 3 days until they sign; if a signature is still missing 7 days after sending, 4.0 reads Yes and the CA and PM are told. On ${testProjectName("Tier_3", "D2.11")}, choose Physical Courier before sending instead: the email has no link, there are no Sign buttons, and after sending the CA types both Date Signed, sets both rows Signed and presses Submit, which locks it. Submit is refused for Digital Signature. The PM and the CR read D2.11 without editing; the OM does not see it.`,
  },
  {
    screen:
      "D2.12 executed contract & audit trail, as the CA, then the PM to approve (RDP-194)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.12`,
    expect: `On ${testProjectName("Tier_1", "D2.12")}, where D2.11 is locked after both sides signed in the app, D2.12 is open for the CA. 1.0 is all the system's: Project Request ID, Date Fully Executed (the day the HE signed, 6 Dec 2026), Project / Client Name, Client Signatory ${client.name}, IMHOGEN Signatory ${staffWith("HE").name}, Head of Engineering, Total Contract Value GHS 94,400.00 and Advance Payment Due GHS 37,760.00 (D2.1's 40%). 2.0: Document Platform Used starts on IMHOGEN App (Digital Signature). The seed has no uploaded contract, so Link to Executed PDF and Link to Digital Audit Certificate start empty with Upload (PDFs only); after signing a real uploaded contract in D2.11 (with UPLOADTHING_TOKEN set), they start on the contract with an Execution page added and on the signing log, each with Open. 3.0 starts on the two Finance tasks, assigned to the Contract Admin and the Finance Officer, each Pending; the tasks and assignees cannot be changed. Invoice Number Issued shows the hint e.g. IMHO-INV26-ADV-010. Press Submit with a file missing, a task Pending, no invoice number or date, 4.0 No or no signature: it is refused. Upload both PDFs, mark both tasks Done, type the invoice number and date, answer Yes, Sign and Submit: it waits for the PM. Log in as the PM, ${loginFor("PM")}: Approve locks D2.12, which opens Workbook 3; Send back returns it to the CA. On ${PAPER_SIGNED_PROJECT}, signed on paper, D2.12 is locked with Physical Scan, Date Fully Executed is the later paper date (8 Dec 2026), and no certificate was asked for. ${testProjectName("Tier_3", "D2.12")} works the same on Tier 3, with T3.D1.15a's total. The FO, the HE, the CR and the client read D2.12 without editing; the OM does not see it.`,
  },
  {
    screen: "D2.13 archived contract record, as the CA (RDP-191)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.13`,
    expect: `On ${testProjectName("Tier_1", "D2.13")}, where D2.12 is locked, D2.13 is open for the CA. 1.0: Project Request ID, Archived By and Archive Date say Filled in when D2.13 is submitted, Project / Client Name names the project and ${client.organisation}, and Permanent Vault Folder Link has Open, which goes to the archive page. 2.0 lists five documents, 2.1 to 2.5: D1.15 Project Brief & Draft Budget, D2.6 Internally Approved Draft, D2.9 Negotiation Meeting Notes, D2.12 Executed PDF and D2.12 Digital Audit Certificate, each with View, which opens its PDF beside the sheet, Status Pending, and a fixed file name such as IMHO_Brief_ClientTestLtd.pdf. (The seed's executed contract and certificate are web links, so their View opens nothing real; after a real upload in D2.12 they open the PDF.) Add row gives 2.6 with a bin. Press Submit with a row Pending, 3.0 No or no signature: it is refused. Mark all Done, answer Yes, Sign and Submit: it says Submitted and locked, and Archived By and Archive Date fill in. On ${ACCEPTED_AS_IS_PROJECT}, where nobody negotiated, D2.13 is locked with row 2.3 reading Not needed in place of its status (Submit does not wait for it); on ${PAPER_SIGNED_PROJECT}, signed on paper, row 2.5 does. ${testProjectName("Tier_3", "D2.13")} shows T3.D1.15a T3 Drafting SOW & Quote in row 2.1. The PM and the CR read D2.13 without editing; the client and the OM do not see it.`,
  },
  {
    screen: "Contract archive page, as the CA (RDP-191)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/archive`,
    expect: `On ${testProjectName("Tier_1", "D2.13")}, the archive lists the five documents of D2.13's 2.0, each with its standard file name, such as IMHO_Brief_ClientTestLtd.pdf, View, which opens it beside the list, and Download, which saves it under that name. A document whose tool is not locked yet says Not started; a document the project does not need says Not needed. The PM and the CR see the archive too; the client and the OM get not found.`,
  },
  {
    screen:
      "D2.14 phase initiation notice, as the CA, then the FO and the PM to sign (RDP-192)",
    loginAs: "CA",
    path: (id) => `/projects/${id}/tools/D2.14`,
    expect: `On ${testProjectName("Tier_1", "D2.14")}, where D2.13 is locked, D2.14 is open for the CA. 1.0: Project Request ID, Notice Date says Filled in when D2.14 is submitted, Project / Client Name names the project and ${client.organisation}, Assigned Project Manager is ${staffWith("PM").name}, and Total Project Timeline is D2.6's 8 weeks. 2.0: Advance Invoice Number starts on D2.12's IMHO-INV26-ADV-010 and Amount Expected on D2.1's 40% of the contract total, GHS 37,760.00; both can be changed. Finance Clearance Signature has no Sign button for the CA. Pick the day the payment cleared: Official Project Start Date (Day 1) follows it, and Target Delivery Date is 8 weeks (56 days) on; change either by hand and it stops following. Link to Executed Contract has View (the seed's contract is a web link, so it opens nothing real). 4.0 starts on the two tasks, each Pending; the Project Manager's reads as text and cannot be chosen. Press Submit with a field empty, the first task Pending or 5.0 No: it is refused. Fill everything, mark the first task Done, answer Yes and press Submit for approval. Log in as the FO, ${loginFor("FO")}: the bell and an email say D2.14 is waiting for their signature; Sign on Finance Clearance Signature. Then the PM, ${loginFor("PM")}, is told and signs Head of Operations / R&D Signature: D2.14 locks, the PM's task reads Done, and Date is today. The PM cannot sign before the FO. ${testProjectName("Tier_3", "D2.14")} works the same on Tier 3, with T3.D1.15a's total. The FO, the PM and the CR read D2.14 without editing; the client and the OM do not see it.`,
  },
  {
    screen: "Empty states, on a tool nobody has started and on empty lists",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D3.1`,
    expect: `On ${testProjectName("Tier_1", "D2.14")}, D3.1 is open but nobody has started it. The PM only reads it, so the sheet shows a line drawing of a gear, which draws itself in once, with Not started yet and The Finance Officer starts it. The same drawings mark every empty result: open the bell as the OM, ${loginFor("OM")}, for You have no notifications.; Comments on a tool nobody has commented on reads No comments yet with a small drawing beside it; so does an empty table, a meeting with no times, a request with no files, and a role nobody is free for. Check light, dark and 375px wide.`,
  },
  {
    screen: "D3.2 systems payment record, as the FO (RDP-196)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.2`,
    expect: `On ${testProjectName("Tier_1", "D3.2")}, where D3.1 is locked with three milestones of GHS 94,400.00, D3.2 is open for the FO under Payments. 1.0: Project Request ID, Tracking Officer (${staffWith("FO").name}), Date Initiated (the day D3.1 locked) and Project / Client Name are the system's; Reference Terms opens D3.1. 2.0 has one row per D3.1 milestone, 2.1 to 2.3, with D3.1's descriptions and amounts (GHS 37,760.00, GHS 37,760.00, GHS 18,880.00) and no Add row or Remove. Row 2.1's Expected Trigger Date starts on the day the contract was signed, 6 Dec 2026; its Actual Invoice Date is D2.12's 9 Dec 2026, its Actual Clearance Date Pending, and its status Awaiting Payment, or Overdue (N days) after 30 Dec 2026. Row 2.2 reads Awaiting D3.3 Trigger and 2.3 Pending. 3.0: Total Project Value GHS 94,400.00, Total Amount Cleared GHS 0.00 and Outstanding Balance GHS 94,400.00 are the system's. Set 2.2's Expected Trigger Date and pick At Risk: it saves by itself, and there is no Submit; come back and change them again. On ${RECEIPT_SENT_PROJECT}, the advance cleared at D2.14 on 20 Dec 2026 and 2.2 was invoiced at D3.6 on 24 Dec 2026 and cleared at D3.8 on 30 Dec 2026: both rows read Cleared On Time, 2.3 Awaiting D3.3 Trigger, Total Amount Cleared GHS 81,184.00 (2.2 at D3.8's reconciled GHS 43,424.00), Outstanding Balance GHS 13,216.00, with the FO's saved dates and Healthy. On ${ADVANCE_OVERDUE_PROJECT}, the advance was invoiced on 20 Oct 2026 and has not cleared, so row 2.1 reads Overdue (N days). ${testProjectName("Tier_3", "D3.2")} works the same on Tier 3, with T3.D1.15a's GHS 60,000.00.`,
  },
  {
    screen: "D3.2 systems payment record, as the PM (RDP-196)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D3.2`,
    expect: `On ${RECEIPT_SENT_PROJECT}, the PM reads D3.2 as the FO keeps it, with nothing to change: the expected dates and Financial Status read as text. On ${testProjectName("Tier_1", "D3.2")}, where the FO has not saved it yet, the PM still sees the whole ledger. The CR reads it the same way; the client and everyone else do not see it.`,
  },
  {
    screen:
      "D3.3 milestone billing trigger, as the PM, then the FO to approve (RDP-197)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D3.3`,
    expect: `On ${testProjectName("Tier_1", "D3.3")}, where D3.1 is locked with three milestones (40% / 40% / 20% of GHS 94,400.00), D3.3 is open for the PM under Payments, with D3.3 · Next milestone listed above the sheet. 1.0: Project Request ID, Project / Client Name (the project and ${client.organisation}) and Recipient (Finance Officer), ${staffWith("FO").name}, are the system's; Trigger Sent By and Date Sent say Filled in when D3.3 is submitted. 2.0: Milestone Achieved starts on 2.2 Fabrication Milestone (Design Approval); its list shows 2.1 Advance Payment (Contract Signing) greyed out (billed through D2.12) and 2.3 Final Handover (System Delivery). Contractual Milestone Value reads 40% / GHS 37,760.00, and 20% / GHS 18,880.00 when you pick 2.3. Proof of Completion Link takes a PDF or image upload. 3.0: answer No to the client's acceptance, or Yes to an open dispute, and press Submit: it is refused and says why; it is refused without the proof or the PM's signature too. Answer Yes and No, upload the proof, Sign on Project Manager Signature (Date fills in) and Submit: Trigger Sent By, Date Sent and Date Trigger Received fill in. Log in as the FO, ${loginFor("FO")}: the bell (and an email) says D3.3 is waiting for your approval. Send back with a reason: Action Taken reads Rejected back to PM and Finance Officer names you, and the PM can change it and submit again. Approve: Action Taken reads Proceed to D3.4 Draft Invoice, D3.3 locks, and a new D3.3 opens for the PM at once, starting on 2.3 with 2.2 greyed out; the sidebar and the list above the sheet show D3.3 · 2.2 Fabrication Milestone (Design Approval) and D3.3 · Next milestone, each opening its own record (?cycle=1, ?cycle=2). Once 2.3 is approved too, no new D3.3 opens. On ${TRIGGER_WAITING_PROJECT}, D3.3 for 2.2 waits for the FO's Approve or Send back; on ${TRIGGER_APPROVED_PROJECT}, 2.2 is approved (Proceed) and D3.3 for 2.3 is open for the PM. ${testProjectName("Tier_3", "D3.3")} works the same on Tier 3, with T3.D1.15a's GHS 60,000.00 (2.2 reads 40% / GHS 24,000.00). The HE and the CR read D3.3 without editing, the FO can only approve or send back, and the client and the OM do not see it.`,
  },
  {
    screen: "D3.4 draft invoice, as the FO (RDP-198)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.4`,
    expect: `On ${testProjectName("Tier_1", "D3.4")}, where D3.1 is locked (40% / 40% / 20% of GHS 94,400.00, Net 21 days, 2% monthly interest, 15% VAT) and the FO approved D3.3 for 2.2, D3.4 is open for the FO under Payments, with D3.4 · 2.2 Fabrication Milestone (Design Approval) above the sheet. 1.0: Project Request ID and Project / Client Name are the system's; Generated By and Date Drafted say Filled in when D3.4 is submitted; Invoice Number says Given when the draft is first saved, then shows the next number, such as IMHO-INV26-002 (the seeded invoice holds 001); Reference Trigger previews this milestone's D3.3; Client Billing Address starts on ${client.organisation} and the request's site location, and can be changed. 2.0: line 2.1 starts on Fabrication Milestone (Design Approval) (40% Milestone), quantity 1, unit price 37760, total GHS 37,760.00; line 2.2 is empty. Add a line: its total, the SUBTOTAL, the VAT (15% of the subtotal, GHS 5,664.00 at the start) and TOTAL AMOUNT DUE update as you type. Type your own VAT and it stops following the subtotal. 3.0 shows the bank details (placeholders until Finance gives the real account), Account Name IMHOGEN LTD, Payment Due Date 21 Days from Issuance and Late Penalty 2% Monthly Interest on outstanding balance. 4.0: Submit is refused with no address, a half-filled line, No, or no signature. Answer Yes, Sign on Finance Officer Signature (Date fills in) and Submit: D3.4 locks at once, with Generated By and Date Drafted filled in, and D3.5 opens for the PM as Head of Finance. On ${INVOICE_DRAFTED_PROJECT}, D3.4 for 2.2 is locked as IMHO-INV26-001, and D3.4 for 2.3 is open, starting on the address used on 2.2 and Final Handover (System Delivery) (20% Milestone) at 18880. On ${INVOICE_SENT_BACK_PROJECT}, the PM failed D3.5's VAT check, so D3.4 for 2.2 is a draft again with your signature cleared and the reason D3.5 sent it back: No. 2.2: VAT should be 15% of the subtotal above the sheet. ${testProjectName("Tier_3", "D3.4")} works the same on Tier 3, with T3.D1.15a's GHS 60,000.00 (2.2 at 24000). The PM and the CR read D3.4 without editing; the client and everyone else do not see it.`,
  },
  {
    screen: "D3.11 overdue accounts report, as the FO (RDP-205)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.11`,
    expect: `On ${testProjectName("Tier_1", "D3.11")} (or ${OVERDUE_LOGGED_PROJECT}), 2.2's invoice fell due 14 days before the seed ran and is not reconciled, so the app opened D3.11 for 2.2: it is a draft for the FO under Payments, with D3.11 · 2.2 Fabrication Milestone (Design Approval) above the sheet. Nobody can start a D3.11 by hand: the daily follow-up job opens one the day after a milestone's invoice falls due unpaid, telling the FO and PM in the app and by email, and never a second for the same milestone. 1.0: Overdue Invoice Number previews the approved invoice; Project / Client Name, Original Due Date, Days Overdue (14 Days, counting up each day), Outstanding Balance (GHS 43,424.00: the invoice total less any D3.7 deposits) and Assigned PM are the system's. 2.0 holds the four fixed steps (2.1 to 2.4), whose Action Taken cannot be changed or removed; fill in dates and notes over several saves, and Add row adds your own step below them. On ${OVERDUE_LOGGED_PROJECT}, 2.1 and 2.2 are already logged. 3.0: Applicable Penalty Rate shows D3.1's 2% Monthly Interest on outstanding balance and Penalty Amount Accrued GHS 868.48 (2% of the balance per month late, a started month counting whole). Save Yes on the revised invoice and Date Issued fills with today; save No and it empties. Submit is refused until both 4.0 questions are answered. ${testProjectName("Tier_3", "D3.11")} works the same on Tier 3 (GHS 27,600.00). The PM, HE, LO, CR and client read D3.11 without editing; everyone else does not see it.`,
  },
  {
    screen:
      "D3.11 overdue accounts report, as the PM signing as Head of Finance, and the Work halted status (RDP-205)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D3.11`,
    expect: `On ${OVERDUE_SUBMITTED_PROJECT}, D3.11 for 2.2 is submitted with the account escalated and the halt answered Yes, and waits for the PM: there is no Approve button and no Save, only Sign on Head of Finance Signature and Send back. Sign: D3.11 approves and locks with the days, balance and penalty it showed, the Date fills in, and the PM, HE and engineers are told in the app and by email that engineering work is halted. The project page (/projects/<id>) then shows a Work halted badge, and every tool after Workbook 3 is read only for everyone until 2.2's D3.8 is approved, which lifts the halt and tells the same people work may resume. Send back instead returns it to the FO as a draft with your reason. On ${OVERDUE_HALTED_PROJECT}, D3.11 for 2.2 is already signed and locked with the halt answered Yes, so the project page shows Work halted.`,
  },
  {
    screen: "D4.1 technical requirement notes, as the LE (RDP-206)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D4.1`,
    expect: `On ${testProjectName("Tier_1", "D4.1")}, where the PM signed 2.2's D3.10, Workbook 4 is open and D4.1 is open for the LE. 1.0: Project Request ID, Project Manager (${staffWith("PM").name}) and Project / Client Name are the system's; Date of Breakdown says Filled in when D4.1 is submitted; Target Project Start Date starts on D2.14's 21 Dec 2026 and can be changed; Reference Contract previews D2.12. 2.0 starts on D1.14's two modules, Mechanical (40 days) and Electronics (20 days), numbered 2.1 and 2.2; module and days can be changed, the role and notes hints read e.g. Mid-Level CAD Engineer and e.g. Must be prolific in Autodesk Inventor, and Add row adds 2.3 with a bin. 3.0 starts on Software License, Specialized Equipment and Testing Apparatus (3.1 to 3.3), whose category cannot be changed or removed; Add row adds 3.4 with its own category. Each row's Status is Available or Needs Procurement. Answer No to ready for Resource Request (D4.2) and Submit: it is refused and says why. Answer Yes and Submit: Date of Breakdown fills in and the PM is told. D4.1 is on Tier 1 only: Tier 3 projects have no D4.1. The OM, AE, HE and CR read D4.1 without editing; the FO, the client and everyone else do not see it.`,
  },
  {
    screen: "D4.1 technical requirement notes, as the PM signing it (RDP-206)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D4.1`,
    expect: `On ${testProjectName("Tier_1", "D4.1")}, once the LE submitted D4.1 (above), it waits for the PM: there is no Approve button, only Sign on Project Manager Signature and Send back. Sign: D4.1 approves and locks and the Date fills in. Send back instead returns it to the LE as a draft with your reason, to change and submit again.`,
  },
  {
    screen: "D4.2 resource request form, as the LE (RDP-207)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D4.2`,
    expect: `On ${testProjectName("Tier_1", "D4.2")}, where the PM signed D4.1, D4.2 is open for the LE. 1.0: Project Request ID, Requesting PM (${staffWith("PM").name}), Project Name and Total Budgeted Labor (GHS), D1.14's Base Labor Subtotal, are the system's; Date of Request says Filled in when D4.2 is submitted. 2.0 starts on D4.1's two rows, Mid-Level CAD Engineer (40 days) and Junior Technician (20 days), numbered 2.1 and 2.2; role and days can be changed, Dates Needed hints DD/MM to DD/MM, and Add row adds 2.3 with a bin. Preferred Engineer lists the engineers (${staffWith("AE").name}, ${staffWith("LE").name}, ${staffWith("HE").name}, ${staffWith("LD").name}) and Any available, and may stay empty. 3.0 has one row per 2.0 row (3.1, 3.2) with no Add row; its Requested Engineer is the row's Preferred Engineer, or its role when none is named; pick ${staffWith("AE").name} on 2.1 and reload: Current Utilization Status reads 15 days on ${ENGINEER_BOOKED_PROJECT}, and another engineer reads Fully available. The LE cannot change 3.0 or 4.0. Fill in the dates and Submit: Date of Request fills in and the HE is told in the app and by email. Tier 3 projects have no D4.2. The PM, OM, AE and CR read D4.2 without editing; the FO, the client and everyone else do not see it.`,
  },
  {
    screen: "D4.2 resource request form, as the HE reviewing it (RDP-207)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/D4.2`,
    expect: `On ${testProjectName("Tier_1", "D4.2")}, once the LE submitted D4.2 (above), the HE answers 3.0 and 4.0 and nothing else: 2.0 cannot be changed, and there is no Submit or Approve, only Sign on Head of Engineering / R&D Signature and Send back. Sign with a 3.0 row unanswered, a No with no Alternative Assignment, or 4.0 answered No: it is refused and says why on that field. Answer each row Yes, or No with an alternative engineer, answer 4.0 Yes and Sign: D4.2 approves and locks and the Date fills in. Send back instead returns it to the LE as a draft with your reason; the LE still cannot change your answers. On ${ENGINEER_BOOKED_PROJECT}, D4.2 is already signed and locked.`,
  },
  {
    screen: "D4.3 team assignment and provisioning record, as the LE (RDP-208)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D4.3`,
    expect: `On ${testProjectName("Tier_1", "D4.3")}, where the HE signed D4.2, D4.3 is open for the LE. 1.0: Project Request ID, Project Manager (${staffWith("PM").name}) and Project Name are the system's; Reference Request previews D4.2; Assignment Date says Filled in when the Head of Engineering signs. 2.0 starts on D4.2's two rows, numbered 2.1 and 2.2: Mid-Level CAD Engineer with ${staffWith("AE").name} for 15 days (approved), and Junior Technician with ${staffWith("LD").name} for 10 days (the HE's alternative). Role, engineer and days can be changed, Assigned Engineer lists the engineers (${staffWith("AE").name}, ${staffWith("LE").name}, ${staffWith("HE").name}, ${staffWith("LD").name}), Project Phase Involvement offers Phase 1 Only to All Phases, and Add row adds 2.3 with a bin. 3.0 starts on D4.1's three tools (3.1 to 3.3); its Assigned Engineer lists only the engineers named in 2.0 and follows 2.0 as it changes; Provisioning Status is Pending or Provisioned. Clear an engineer in 2.0, or answer 4.0 No, and Submit: it is refused and says why. Fill them in, answer Yes and Submit: the HE is told in the app and by email. Tier 3 projects have no D4.3. The PM, AE, LD and CR read D4.3 without editing; the FO, the client and everyone else do not see it.`,
  },
  {
    screen:
      "D4.3 team assignment and provisioning record, as the HE signing it (RDP-208)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/D4.3`,
    expect: `On ${testProjectName("Tier_1", "D4.3")}, once the LE submitted D4.3 (above), it waits for the HE: there is no Approve button, only Sign on Head of Engineering Signature and Send back. Sign: D4.3 approves and locks, Assignment Date and Date fill in, and each rostered engineer who held no role on the project now holds AE on it (see the project's team page) and is told in the app and by email. Send back instead returns it to the LE as a draft with your reason. On ${ENGINEER_BOOKED_PROJECT}, D4.3 is already signed and locked, which is where another project's D4.2 reads ${staffWith("AE").name}'s 15 booked days.`,
  },
  {
    screen: "D4.4 access confirmation log, as the HE (RDP-209)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/D4.4`,
    expect: `On ${testProjectName("Tier_1", "D4.4")}, where the HE signed D4.3, D4.4 is open for the HE. 1.0: Project Request ID, Project / Client Name and Total Team Size (2 Engineers, D4.3's roster) are the system's; Executing Admin/IT and Date Executed say Filled in when D4.4 is submitted. 2.0 starts on Google Drive Workspace, CAD Vault / Server, Communication Channel and QMS Documentation Hub (2.1 to 2.4) with their Required Action, which cannot be changed or removed; Verification Check hints Link provided?, Permissions verified?, PM made Admin? and Linked?, and each Status starts on Pending. Add row adds 2.5 with its own workspace and action. Submit with a No, a Pending, 3.0 answered No or no Admin Signature: it is refused and says why. Answer every check Yes, mark every row Done, answer 3.0 Yes, Sign and Submit: Executing Admin/IT, Date Executed and Date fill in and the PM is told in the app and by email. Tier 3 projects have no D4.4. The LE, AE, LD and CR read D4.4 without editing; the FO, the client and everyone else do not see it.`,
  },
  {
    screen: "D4.4 access confirmation log, as the PM approving it (RDP-209)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D4.4`,
    expect: `On ${testProjectName("Tier_1", "D4.4")}, once the HE submitted D4.4 (above), the PM sees Approve and Send back. Approve: D4.4 locks. Send back instead returns it to the HE as a draft with your reason, to change and submit again.`,
  },
  {
    screen: "D4.5 internal kick-off deck, as the PM (RDP-210)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D4.5`,
    expect: `On ${testProjectName("Tier_1", "D4.5")}, where D4.4 is locked, D4.5 is open for the PM. Project Request ID, Prepared By (Project Manager) and Project / Client Name are the system's; Link to Presentation Deck takes an uploaded PDF. 2.0 starts on Client Background & Ultimate Vision, Hard Scope Boundaries (What we are NOT doing), Strict Timeline & Handover Dates, Financial/Budget Constraints for Prototyping and Known Technical & Operational Risks (2.1 to 2.5), which cannot be changed or removed, each with View on its source document: D1.8, D1.13, D2.12's executed contract, D1.14 and D1.11. Add row adds 2.6 with a topic of your own and no source. Submit without the deck, with a topic answered No, with 3.0 answered No or without the Project Manager Signature: it is refused and says why. Upload the deck, answer every topic and 3.0 Yes, Sign and Submit: D4.5 locks straight away, with no approver, and Date shows the day you signed. Tier 3 projects have no D4.5.`,
  },
  {
    screen: "D4.5 internal kick-off deck, as the LE reading it (RDP-210)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D4.5`,
    expect: `On ${testProjectName("Tier_1", "D4.5")}, the LE reads D4.5 without editing and can open the deck once the PM uploaded it. The AE, LD, HE and CR read it too; the FO, the client and everyone else do not see it.`,
  },
  {
    screen: "D4.6 kick-off calendar invite and agenda, as the PM (RDP-211)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D4.6`,
    expect: `On ${testProjectName("Tier_1", "D4.6")}, where D4.5 is locked, D4.6 is open for the PM. Project Request ID, Lead Facilitator (${staffWith("PM").name}) and Required Attendees (${staffWith("AE").name}, ${staffWith("LD").name}, D4.3's roster) are the system's. Meeting Date, Time and Location / Link start empty, the last with the hint HQ / Google Meet; the time is Ghana time (GMT). 2.0 starts on the sheet's message: Team, We are officially kicking off engineering execution for the project's name, and the four agenda items; it can be changed. Calendar Invite sent to all rostered engineers? reads No and cannot be picked. Send invite is greyed out with Send invite needs: add the meeting date; add the time; add the location or link. Pick a date and time ahead, type a place and press Send invite: it says Invite sent and the 3.0 answer reads Yes. Each rostered engineer and the PM get one email, Internal Kick-off: the project's name, with the script, When and Where, and invite.ics (with no RESEND_API_KEY set, it is only recorded in the email log). Press it again: nothing new is sent. Change the time and press it again: an update to the same meeting goes. Press Submit before sending, or with Room/Platform booked? No: it is refused. Answer Yes and Submit: D4.6 reads Locked. The client, the LE, AE, LD, LO and CR read D4.6 without editing; anyone else does not see it, and a Tier 3 project has no D4.6.`,
  },
  {
    screen: "D4.7 kick-off meeting minutes, as the LE (RDP-212)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D4.7`,
    expect: `On ${testProjectName("Tier_1", "D4.7")}, where D4.6 is locked, D4.7 is open for the LE. Project Request ID and Lead Facilitator (PM) (${staffWith("PM").name}) are the system's; Actual Meeting Date starts on D4.6's 5 January 2027 and can be changed; Start / End Time has the hint 00:00 to 00:00. Note Taker, Engineer Raising Point and Assigned To list ${staffWith("AE").name}, ${staffWith("LD").name} (D4.3's roster) and ${staffWith("PM").name}. 2.0 lists 2.1 ${staffWith("AE").name}, Mid-Level CAD Engineer and 2.2 ${staffWith("LD").name}, Junior Technician, which cannot be changed or removed; Add row adds 2.3, where the name and role are typed, and Remove takes it out again. 3.0 starts on one row, 3.1, with the sheet's hints, and 4.0 on one row with no SN; both can grow. Submit with an attendee's Present? empty, or with 5.0 answered No: it is refused and says why. Answer them and Submit: the PM is told in the app and by email. Tier 3 projects have no D4.7.`,
  },
  {
    screen: "D4.7 kick-off meeting minutes, as the PM (RDP-212)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D4.7`,
    expect: `On ${testProjectName("Tier_1", "D4.7")}, once the LE submitted D4.7, the PM reads it without editing and sees Sign on Project Manager Signature. Sign: Date shows the day you signed and D4.7 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The client, AE, LD, LO and CR read D4.7 without editing; anyone else does not see it.`,
  },
  {
    screen: "D4.8 locked project baseline, as the HE (RDP-213)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/D4.8`,
    expect: `On ${testProjectName("Tier_1", "D4.8")}, where D4.7 is locked, D4.8 is open for the HE. Project Request ID, Project / Client Name and Total Approved Budget (GHS) (D1.14's Total Project Value) are the system's; Locked By and Date Locked say they are filled in when the Project Manager signs. 2.0 starts on Phase 1: Conceptual Design & CAD, Phase 2: Client Review & Iteration and Phase 3: Prototype Fabrication, numbered 2.1 to 2.3, with 2.1 starting on D4.1's 21 December 2026. Pick 2.1's end date: its Allocated Working Days fills in, counting Monday to Friday, and 2.2 starts the next day; TOTAL PROJECT DURATION adds up the rows in days. Pick 2.2's start by hand: it stays when 2.1's end changes. Rows can be renamed, added and removed. 3.0 lists 3.1 ${staffWith("AE").name}, Mid-Level CAD Engineer, 15 Days and 3.2 ${staffWith("LD").name}, Junior Technician, 10 Days (D4.3's roster), with no Add row; type each Cost Impact Buffer (hints e.g. Max 2 days overtime, e.g. None). Submit with a date missing, an end before its start, or 4.0 answered No: it is refused and says why. Fill them and answer Yes, then Submit: the PM is told in the app and by email. Tier 3 projects have no D4.8.`,
  },
  {
    screen: "D4.8 locked project baseline, as the PM (RDP-213)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D4.8`,
    expect: `On ${testProjectName("Tier_1", "D4.8")}, once the HE submitted D4.8, the PM reads it without editing and sees Sign on Head of Operations / Engineering Signature. Sign: Locked By shows your name, Date Locked and Date show the day you signed, and D4.8 reads Locked. Or Send back with a reason: it goes back to the HE as a draft. The LE and CR read D4.8 without editing; anyone else, the client too, does not see it.`,
  },
  {
    screen: "T3.D4.8a drafting assignment and baseline, as the AE (RDP-214)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/T3.D4.8a`,
    expect: `On ${testProjectName("Tier_3", "T3.D4.8a")}, where D3.10 is locked, Workbook 4 shows only T3.D4.8a, open for the AE; no D4.1 to D4.8 show, and a Tier 1 project never shows T3.D4.8a. Project Request ID is the system's. 1.0 shows the direct assignment note and T3.D1.15a's Delivery Timeline (2 weeks), then one row, 1.1, starting on your name, with hints e.g. 3D Modeling/Surfacing and e.g. 16 Hrs; Add row adds 1.2. Pick a Start Date: Target Delivery Date fills in two weeks later; pick a target date by hand and moving the start no longer changes it. 2.0 has three locked rows: 2.1 Client Source Data offers Ready or Missing and its Direct Link shows View, which opens the client's D1.1 web form with their files; 2.2 Project CAD Folder offers Created or Pending with a link to type; 2.3 Software License offers Verified or Pending with the hint e.g. Autodesk Inventor. 3.0's Requirements start on T3.D1.3a's ISO, General and STEP, each editable, beside the fixed Reference Standards. 4.0 shows the kick-off bypass line. Submit without Ready, Created and Verified, or before signing Assigned Engineer Signature, is refused and says why. Sign, then Submit: the PM is told in the app and by email.`,
  },
  {
    screen: "T3.D4.8a drafting assignment and baseline, as the PM (RDP-214)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/T3.D4.8a`,
    expect: `On ${testProjectName("Tier_3", "T3.D4.8a")}, once the AE submitted T3.D4.8a, the PM reads it without editing and sees Sign on Project Manager Signature. Sign: both Dates show the day each signed, T3.D4.8a reads Locked, and each engineer in 1.0 not yet on the project now holds AE on it and is told. Or Send back with a reason: it goes back to the AE as a draft. The OM, LE, LD, HE and CR read it without editing; anyone else, the client too, cannot open it.`,
  },
  {
    screen: "P1.1 design brief, as the LE (RDP-215)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P1.1`,
    expect: `On ${testProjectName("Tier_1", "P1.1")}, where D4.8 is locked, Workbook 5 shows P1.1, open for the LE; a Tier 3 project has no P1.1. PROBLEM DEFINITION, OBJECTIVES, SYSTEM BOUNDARY and INPUT / OUTPUT DEFINITION show their boxes with the sheet's hints (Clear description of the problem being solved, and so on). STAKEHOLDER ANALYSIS starts on User, Client, Manufacturer, Maintenance, Designer and Regulator, which can be renamed and removed, and Add row adds more. CONSTRAINTS shows its seven constraint types and INITIAL SUCCESS METRICS Performance, Efficiency, Safety and Cost, with no Add row. ASSUMPTIONS starts on one row numbered 1; Add row numbers the next 2, then 3, and removing one renumbers the rest. APPROVAL SECTION is a table of Prepared By, Reviewed By and Approved By, each with a Name listing the project's people, a Signature/Approval and a Date. Submit with Problem Statement, Primary Objective, System Description or a Name missing: it is refused and says why. Fill them and Submit, then Sign on Prepared By: the PM is told in the app and by email.`,
  },
  {
    screen: "P1.1 design brief, as the PM (RDP-215)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/P1.1`,
    expect: `On ${testProjectName("Tier_1", "P1.1")}, once the LE submitted P1.1 and signed Prepared By, the PM reads it without editing and sees Sign on Reviewed By. Sign: the HE is told in the app and by email. Or Send back with a reason: it goes back to the LE as a draft.`,
  },
  {
    screen: "P1.1 design brief, as the HE (RDP-215)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P1.1`,
    expect: `On ${testProjectName("Tier_1", "P1.1")}, once the PM signed Reviewed By, the HE reads P1.1 without editing and sees Sign on Approved By. Sign: P1.1 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The client, AE, QA and CR read P1.1 without editing; anyone else does not see it.`,
  },
  {
    screen: "P1.2 life phase analysis, as the LE (RDP-216)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P1.2`,
    expect: `On ${testProjectName("Tier_1", "P1.2")}, where P1.1 is locked, Workbook 5 shows P1.2, open for the LE; a Tier 3 project has no P1.2. Reference documents shows D1.8 Needs Assessment Notes and D1.13 Draft Scope of Work as PDF previews of the project's records. LIFE PHASE ANALYSIS TABLE and INTERACTION ANALYSIS each start on the ten life phases, Planning & Design to Disposal/End-of-Life, which cannot be renamed or removed; Add row adds a phase whose name the LE types, and Remove takes it away again. CONTROL CHECKPOINTS shows Completeness, Clarity, Depth and Approval with their requirements and who is responsible, read only, with no Add row. Submit with any cell but Notes empty: it is refused and says which rows miss what. Fill them and Submit: the HE is told in the app and by email.`,
  },
  {
    screen: "P1.2 life phase analysis, as the HE (RDP-216)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P1.2`,
    expect: `On ${testProjectName("Tier_1", "P1.2")}, once the LE submitted P1.2, the HE reads it without editing and sees Approve. Approve: P1.2 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The client, PM, AE, QA and CR read P1.2 without editing; anyone else does not see it.`,
  },
  {
    screen: "P1.3 life phase requirements, as the LE (RDP-217)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P1.3`,
    expect: `On ${testProjectName("Tier_1", "P1.3")}, where P1.2 is locked with the ten life phases and Recycling added, Workbook 5 shows P1.3, open for the LE; a Tier 3 project has no P1.3. Reference documents shows D1.8 Needs Assessment Notes and D1.13 Draft Scope of Work as PDF previews. LIFE PHASE REQUIREMENTS TABLE starts on eleven rows, LP-001 to LP-011, Planning & Design to Recycling, each with Life Phase and Source (P1.2 Ref) on its phase; Source lists the eleven phases, and Requirement Type offers Functional, Non-Functional, Constraint and Safety, Priority F, S and W. Add row adds LP-012; removing a row renumbers the rest. REQUIREMENT WRITING GUIDE and REQUIREMENT TYPE GUIDE show the sheet's rows side by side on a wide screen, one under the other on a phone, and CONTROL CHECKPOINTS shows Completeness, Clarity, Traceability and Approval, all read only. Submit with a cell empty: it is refused and says which row misses what. Point Recycling's row at another Source and Submit: it is refused with Every life phase on P1.2 needs a requirement: Recycling. Fill every row and Submit: the HE is told in the app and by email.`,
  },
  {
    screen: "P1.3 life phase requirements, as the HE (RDP-217)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P1.3`,
    expect: `On ${testProjectName("Tier_1", "P1.3")}, once the LE submitted P1.3, the HE reads it without editing and sees Approve. Approve: P1.3 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The client, PM, AE, QA and CR read P1.3 without editing; anyone else does not see it.`,
  },
  {
    screen: "P1.4 system-based requirements, as the LE (RDP-218)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P1.4`,
    expect: `On ${testProjectName("Tier_1", "P1.4")}, where P1.3 is locked with a requirement for each of the eleven life phases and a second for Assembly, Workbook 5 shows P1.4, open for the LE; a Tier 3 project has no P1.4. Reference documents shows D1.8 Needs Assessment Notes and D1.13 Draft Scope of Work as PDF previews. SYSTEM-BASED REQUIREMENTS TABLE starts on seventeen rows, SR-001 to SR-017, with System Element and Category locked: Input and Output each Material, Energy, Information and Living Thing; Operator Human System to Environment (Active/Reactive); Process/System Technical Process to External Context. Ref. Life Phase (P1.3) lists the eleven phases, Assembly once; Type offers Actors to External Context, Class of Properties Functional to Information, Priority F, S and W. Add row adds SR-018, with System Element a select and Category typed; removing it renumbers the rest. CLASS OF PROPERTIES GUIDE and TYPE GUIDE show the sheet's rows side by side on a wide screen, one under the other on a phone, and CONTROL CHECKPOINTS shows Completeness, Clarity, Traceability, Balance and Approval, all read only. Write N/A as SR-004's statement and tolerance and leave its selects empty: Submit lets it through. Leave any cell of another row empty and Submit: it is refused and marks the row and cell. Fill every row and Submit: the HE is told in the app and by email.`,
  },
  {
    screen: "P1.4 system-based requirements, as the HE (RDP-218)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P1.4`,
    expect: `On ${testProjectName("Tier_1", "P1.4")}, once the LE submitted P1.4, the HE reads it without editing and sees Approve. Approve: P1.4 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The client, PM, AE, QA and CR read P1.4 without editing; anyone else does not see it.`,
  },
  {
    screen:
      "P1.5 environmental and regulatory requirements, as the LE (RDP-219)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P1.5`,
    expect: `On ${testProjectName("Tier_1", "P1.5")}, where P1.4 is locked and P1.3 has a requirement for each of the eleven life phases and a second for Assembly, Workbook 5 shows P1.5, open for the LE; a Tier 3 project has no P1.5. Reference documents shows D1.8 Needs Assessment Notes and D1.13 Draft Scope of Work as PDF previews. ENVIRONMENT & REGULATORY REQUIREMENTS TABLE starts on eleven rows, ER-001 to ER-011, with Category and Sub-Context locked: Environmental Physical Environment to Cultural Acceptance; Regulatory Safety Compliance and Industry Standards; Legal Local Laws & Policies; Social Cultural Acceptance; Economic Market Constraints; Supply Chain Material Availability. Ref. Life Phase lists the eleven phases, Assembly once; Class of Properties offers Environmental to Reliability, Priority F, S and W. Add row adds ER-012, with Category a select and Sub-Context typed; removing it renumbers the rest. CATEGORY GUIDE and CLASS OF PROPERTIES GUIDE show the sheet's rows side by side on a wide screen, one under the other on a phone, and CONTROL CHECKPOINTS shows Completeness, Accuracy, Traceability, Compliance and Approval, all read only. Write N/A as ER-003's statement and tolerance and leave its source and selects empty: Submit lets it through. Leave any cell of another row empty and Submit: it is refused and marks the row and cell. Fill every row and Submit: the HE is told in the app and by email.`,
  },
  {
    screen:
      "P1.5 environmental and regulatory requirements, as the HE (RDP-219)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P1.5`,
    expect: `On ${testProjectName("Tier_1", "P1.5")}, once the LE submitted P1.5, the HE reads it without editing and sees Approve. Approve: P1.5 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The client, PM, AE, QA and CR read P1.5 without editing; anyone else does not see it.`,
  },
  {
    screen: "P1.6 master design specification, as the LE (RDP-220, RDP-224)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P1.6`,
    expect: `On ${testProjectName("Tier_1", "P1.6")}, where P1.3, P1.4 and P1.5 are locked, Workbook 5 shows P1.6 Master Design Specification, open for the LE; a Tier 3 project has no P1.6. The page is one part, with no P2 steps and no review. DESIGN SPECIFICATION TABLE starts on 26 rows, DS-001 to DS-026, with Specification Category locked: Purpose, Function Properties, Function-Determined Properties, Operational Properties, Manufacturing and Distribution four rows each, End-of-Life two. Source Requirement (P1.3/1.4/1.5) opens a list of the project's LP-, SR- and ER- requirements, each with its statement; tick several and the cell shows their IDs, such as SR-005, ER-006, and pressing an ID opens P1.3, P1.4 or P1.5 as a PDF. System Element offers Input, Process, Operator and Output, Class of Properties Functional to Information, Priority F, S and W. Add row adds DS-027 with Specification Category a select. SPECIFICATION CATEGORY GUIDE and SYSTEM FACTOR INTEGRATION sit side by side on a wide screen, one under the other on a phone, then CONTROL CHECKPOINTS, all read only. Submit with a cell empty or a row with no Source Requirement: it is refused and says what is missing. Fill every row and Submit: the HE is told in the app and by email.`,
  },
  {
    screen: "P1.6 master design specification, as the HE (RDP-220, RDP-224)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P1.6`,
    expect: `On ${testProjectName("Tier_1", "P1.6")}, once the LE submitted P1.6, the HE reads it without editing, the picked requirement IDs still open as PDFs, and sees Approve. Approve: P1.6 reads Locked, and P2.1 opens for the LE. Or Send back with a reason: it goes back to the LE as a draft. The client, PM, AE, QA and CR read P1.6 without editing; anyone else does not see it.`,
  },
  {
    screen: "P2.1 design work planning & strategy, as the LE (RDP-224)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P2.1`,
    expect: `On ${testProjectName("Tier_1", "P2.1")}, where P1.6 is locked, Workbook 5 shows P2.1 Design Work Planning & Strategy, open for the LE, and P2.2 not open yet; a Tier 3 project has no P2.1. P2 — DESIGN WORK PLANNING & STRATEGY holds the eight steps P2.1 to P2.8, their text locked, Status on Pending, Remarks open, and no Add row. P2 — REVIEW SUMMARY (six review areas), OVERALL DECISION and Reviewer Comments are greyed out for the LE. Reference documents shows D1.8, D1.13 and D1.15 as PDF previews. Submit with a step still Pending: it is refused with "Every P2 step must be Complete". Mark every step Complete and Submit: the HE is told in the app and by email.`,
  },
  {
    screen: "P2.1 design work planning & strategy, as the HE (RDP-224)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P2.1`,
    expect: `On ${testProjectName("Tier_1", "P2.1")}, once the LE submitted P2.1, the HE reads the P2 steps without editing. P2 — REVIEW SUMMARY starts on Technical Strategy, Feasibility, Time Plan, Cost Estimate, Resource Allocation and Risk Exposure; the HE types Key Findings and Action Required, picks a Decision and a Responsible person from the project's people, and can add review areas of their own. Pick OVERALL DECISION Approved: Approve shows, and approving locks P2.1 and opens P2.2 (refused while a review row lacks Key Findings or Decision). Pick Revise or Reject: Send back shows instead; it needs Reviewer Comments, and sends P2.1 back to the LE as a draft with those comments as the reason. On ${testProjectName("Tier_1", "P2.2")}, P2.1 reads Locked with its review. The PM and CR read P2.1 without editing; anyone else, the client included, does not see it.`,
  },
  {
    screen: "P2.2 design execution plan, as the LE (RDP-221)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P2.2`,
    expect: `On ${testProjectName("Tier_1", "P2.2")}, where P2.1 is locked, Workbook 5 shows P2.2, open for the LE; a Tier 3 project has no P2.2. PROJECT OVERVIEW asks for the objective, scope, key deliverables and success criteria. PROJECT PHASE PLAN holds CATK1 (Problem Definition) to CATK5 (Validation & Output) and no Add row: pick a phase's Start and End Date and its Duration (Days) fills in. TASK BREAKDOWN STRUCTURE opens on five empty tasks, TID 1 to 5: pick a Linked Tool and the task's dates fill from that phase, and a date picked by hand stays; Dependency offers None and the other tasks (Task 1, Task 2…), and Owner the project's people. MILESTONES & GATES starts on the six milestones with their gates G1 to G5, each Due Date following the end of its gate's phase; add a row to type a milestone and pick its gate. RESOURCE PLAN starts on Human Resources, Tools & Software, Materials and Budget; RISK MANAGEMENT on one row; PERFORMANCE TRACKING on Time (Days), Task Completion Rate (%), Rework Count and Quality Score, where a numeric Target and Actual fill the Variance (100% and 10% give 90 %); COMMUNICATION PLAN on Project Review, Technical Review and Gate Review; CHANGE MANAGEMENT empty. CONTROL CHECKPOINTS lists the five control points, each needing a Responsible person. Reference documents shows D1.8, D1.13 and D1.15 as PDF previews. Submit with the overview empty, a phase undated or unowned or ending before it starts, a task incomplete or a checkpoint unassigned: it is refused and says what is missing. Fill them and Submit: the HE is told in the app and by email.`,
  },
  {
    screen: "P2.2 design execution plan, as the HE (RDP-221)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P2.2`,
    expect: `On ${testProjectName("Tier_1", "P2.2")}, once the LE submitted P2.2, the HE reads it without editing and sees Approve. Approve: P2.2 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The PM and CR read P2.2 without editing; anyone else, the client included, does not see it.`,
  },
  {
    screen: "P3a.1 transformation process diagram, as the LE (RDP-222)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3a.1`,
    expect: `On ${testProjectName("Tier_1", "P3a.1")}, where P2.2 is locked, Workbook 5 shows P3a.1, open for the LE; a Tier 3 project has no P3a.1. Types of operands reads 1. Material - M, 2. Energy - E, 3. Information - I, 4. Living Thing - L. Operators opens on four empty rows under Human System, Technical System, Environment, Information System and Management System. Under P3.1 — Establish the Transformation Process, type the Transformation Process; Input Operands (Type, then Operand) and Output Operands (Operand, then Type) each open on one row, Type offering M, E, I and L. The P3a diagram draws as you type: the process in a dark box, the inputs on its left as "Fresh Meat (M)" with an arrow in, the outputs on its right with an arrow out, and the five operator groups above it, each with an arrow down, an empty group still showing its heading; at 375px wide it stacks operators, inputs, process, outputs. Notes opens on row 1, and Add row numbers 2, 3. Review Comments cannot be typed. Reference documents shows D1.8, D1.13 and D1.15 as PDF previews. Submit with no process, no input, an output with no Type or no operator: it is refused and marks each. Fill them and Submit: the HE is told in the app and by email. Download the PDF: it holds the diagram.`,
  },
  {
    screen: "P3a.1 transformation process diagram, as the HE (RDP-222)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P3a.1`,
    expect: `On ${DIAGRAM_SUBMITTED_PROJECT}, the LE submitted P3a.1 with the sample's meat slicer: the diagram shows Fresh Meat (M) and Electricity (E) going into "Transform Fresh Meat into slices of Meat", Sliced Meat (M) coming out, and Butcher, Worktable and the rest above it. The HE reads everything without editing but Review Comments, which saves as it is typed, and sees Approve and Send back. Approve: P3a.1 reads Locked, with the comments kept. Or Send back with a reason: it goes back to the LE as a draft. The client, PM, AE and CR read P3a.1 and its diagram without editing; anyone else does not see it.`,
  },
  {
    screen: "P3a.2 technical operations process, as the LE (RDP-223)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3a.2`,
    expect: `On ${testProjectName("Tier_1", "P3a.2")}, where P3a.1 is locked, Workbook 5 shows P3a.2, open for the LE; a Tier 3 project has no P3a.2. Operators reads 1. Human System - HuS, 2. Technical System - TS, 3. Environment - Env, 4. Information System - IS, 5. Management System - MS. Under P3.1.1 — Assumed Operations Process, Operation stages opens on one empty stage numbered 1, and Add row numbers 2, 3. Upstream (SID) and Downstream (SID) offer "-" and every other stage by its SID, never the stage itself; Operator(s) takes several of HuS, TS, Env, IS and MS. The Operations flow draws as you type: one box per stage reading "1 Load Meat" over its operators "HuS | TS", an arrow to the next box when the stage's Downstream is that box, Start on a stage with no upstream and End on one with no downstream; at 375px wide the boxes stack top to bottom. Remove a stage: the rest renumber and their Upstream and Downstream still name the same stages, a link to the removed one cleared. Review Comments cannot be typed. Reference documents shows D1.8, D1.13 and D1.15 as PDF previews. Submit with a stage missing its Process Stage, Operator(s), Operator Action Description, Technological Principles or Effects On operands: it is refused and marks each cell. Fill them and Submit: the HE is told in the app and by email. Download the PDF: it holds the flow.`,
  },
  {
    screen: "P3a.2 technical operations process, as the HE (RDP-223)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P3a.2`,
    expect: `On ${OPERATIONS_SUBMITTED_PROJECT}, the LE submitted P3a.2 with the sample's meat slicer: the flow draws 1 Load Meat → 2 Set Slice Thickness → … → 7 Stop Machine, each box with its operators, such as "5 Slice Meat" over "TS". The HE reads everything without editing but Review Comments, which saves as it is typed, and sees Approve and Send back. Approve: P3a.2 reads Locked, with the comments kept. Or Send back with a reason: it goes back to the LE as a draft. The AE and CR read P3a.2 and its flow without editing; anyone else, the client and PM included, does not see it.`,
  },
  {
    screen: "P3a.3 technical process diagram, as the LE (RDP-225)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3a.3`,
    expect: `On ${testProjectName("Tier_1", "P3a.3")}, where P3a.2 is locked, Workbook 5's P3a folder shows P3a.3 after P3a.2, open for the LE; a Tier 3 project has no P3a.3. Technical Process Diagram shows "Nothing drawn yet" with Open canvas. Open canvas: a full-screen window titled Technical Process Diagram opens on a blank canvas, with Excalidraw's own toolbar (shapes, arrows, text, pen, image, undo and redo, zoom) and Cancel and Save and close at the top. Insert an image with the image tool (from a file, the phone camera or a paste), draw arrows and text over it, and Save and close: the picture shows on the page, as wide as the box, with Edit under it. An image over 10 MB is refused with "This image is over 10 MB. Use a smaller photo or scan." Edit reopens the canvas with everything on it; change it and save, and the picture follows; reload the page and it stays. Change something and press Cancel: it asks "Throw away your changes?" first. The canvas follows the app's light or dark theme. There is no second canvas and no separate upload button. Review Comments cannot be typed. Submit with nothing drawn: it is refused with "Draw or add an image on the canvas". Draw and Submit: the HE is told in the app and by email, and Edit becomes View, which opens the canvas to zoom and pan only. Download the PDF: it holds the picture, fitted to the page.`,
  },
  {
    screen: "P3a.3 technical process diagram, as the HE (RDP-225)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P3a.3`,
    expect: `On ${DRAWING_SUBMITTED_PROJECT}, the LE submitted P3a.3 with a drawing of the sample's meat slicer: five boxes from "1 Load meat" to "5 Collect slices" joined by arrows, "4 Slice meat" shaded, with Operator (HuS) above the first and Motor drive (TS) under the fourth. View opens it full screen to zoom and pan, without changing it, and Close shuts it. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back. Approve: P3a.3 reads Locked, with the comments kept. Or Send back with a reason: it goes back to the LE as a draft, and the LE can edit the canvas again. The AE and CR see the picture and View; anyone else, the client and PM included, does not see P3a.3. Download the PDF: it holds the picture.`,
  },
  {
    screen: "P3b.1 complete function structure, as the LE (RDP-226)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3b.1`,
    expect: `On ${testProjectName("Tier_1", "P3b.1")}, where P3a.3 is locked, Workbook 5's side tree shows a new P3b folder holding P3b.1, open for the LE; a Tier 3 project has no P3b.1. Under "P3.2 — Work out the complete function structure of the TS(s)" the Functions table starts on one empty row, FID 1, with Function Name, Parameters, Units, Quantities, Linked SID, Operators, Operators Description, Evoked Functions and Evoked Function Description. Type "Position Meat" in Function Name and leave the cell: "Position" reads in bold; click back in and it is plain text again. Linked SID lists P3a.2's seven stages, "S1: Load Meat" to "S7: Stop Machine", and takes several, such as S3 and S4, shown as "S3, S4". Add rows: FID counts 2, 3; remove one and the rest renumber. Leave a needed cell empty, or write an Evoked Function without its description, and Submit: it is refused, with the message under that row's cell ("Required", or "Required with the Evoked Functions"). Review Comments cannot be typed. Fill every row and Submit: the HE is told in the app and by email. Download the PDF: the table shows each Function Name's first word in bold.`,
  },
  {
    screen: "P3b.1 complete function structure, as the HE (RDP-226)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P3b.1`,
    expect: `On ${FUNCTIONS_SUBMITTED_PROJECT}, the LE submitted P3b.1 with the sample meat slicer's fourteen functions, from "Position Meat" to "Isolate Power", each name's first word in bold, "Feed Meat" linked to S3, S4 and evoking "Hold Meat". The HE writes Review Comments, which save as they are typed, and sees Approve and Send back. Approve: P3b.1 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The AE and CR can read it; anyone else, the client and PM included, does not see P3b.1. Download the PDF: the table shows the bold action words.`,
  },
  {
    screen: "P3b.2 evoked function structure, as the LE (RDP-227)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3b.2`,
    expect: `On ${testProjectName("Tier_1", "P3b.2")}, where P3b.1 is locked, the P3b folder holds P3b.2 after P3b.1, open for the LE; a Tier 3 project has no P3b.2. Under "P3.2 — Evoked Functions and Properties" the Evoked Functions table starts on one row from P3b.1: EFID 1, "Hold Meat" with "Hold" in bold, Linked FID "9: Feed Meat" with a lock, and Operators Description "Holds meat in place during cutting.". The name and description can be changed; the row has no Remove and its Linked FID cannot be changed. Fill in Parameters "Motion of Meat", Units "mm", Quantities "±1" and Operators "Feed Mechanism". Add a row: EFID 2, its Linked FID lists P3b.1's fourteen functions, "1: Position Meat" to "14: Isolate Power", and it can be removed. Leave a needed cell of the added row empty and Submit: it is refused, with "Required" under that row's cell. Important Properties may stay empty. Review Comments cannot be typed. Fill every row and Submit: the HE is told in the app and by email. Download the PDF: the table shows each name's first word in bold.`,
  },
  {
    screen: "P3b.2 evoked function structure, as the HE (RDP-227)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P3b.2`,
    expect: `On ${EVOKED_SUBMITTED_PROJECT}, the LE submitted P3b.2 with the sample's evoked function: EFID 1, "Hold Meat" with "Hold" in bold, Motion of Meat, mm, ±1, Linked FID "9: Feed Meat", Feed Mechanism, "Holds meat in place during cutting.". The HE writes Review Comments, which save as they are typed, and sees Approve and Send back. Approve: P3b.2 reads Locked. Or Send back with a reason: it goes back to the LE as a draft. The AE and CR can read it; anyone else, the client and PM included, does not see P3b.2. Download the PDF: the table shows the bold action word.`,
  },
  {
    screen: "P3b.3 TS function structure diagram, as the LE (RDP-228)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3b.3`,
    expect: `On ${testProjectName("Tier_1", "P3b.3")}, where P3b.2 is locked, the P3b folder shows P3b.3 after P3b.2, open for the LE; a Tier 3 project has no P3b.3. TS Function Structure Diagram shows "Nothing drawn yet" with Open canvas. Open canvas: a full-screen window titled TS Function Structure Diagram opens on a blank canvas. Insert an image with the image tool, draw the function structure over it, and Save and close: the picture shows on the page, as wide as the box, with Edit under it. Edit reopens it with everything on it; reload the page and it stays. Change something and press Cancel: it asks "Throw away your changes?" first. There is no second canvas and no separate upload button. Review Comments cannot be typed. Submit with nothing drawn: it is refused with "Draw or add an image on the canvas". Draw and Submit: the HE is told in the app and by email, and Edit becomes View, which opens the canvas to zoom and pan only. Download the PDF: it holds the picture, fitted to the page.`,
  },
  {
    screen: "P3b.3 TS function structure diagram, as the HE (RDP-228)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P3b.3`,
    expect: `On ${FUNCTION_DIAGRAM_SUBMITTED_PROJECT}, the LE submitted P3b.3 with a sample drawing (the seed reuses the sample diagram picture, its own copy). View opens it full screen to zoom and pan, without changing it, and Close shuts it. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back. Approve: P3b.3 reads Locked, with the comments kept. Or Send back with a reason: it goes back to the LE as a draft, and the LE can edit the canvas again. The AE, LD and CR see the picture and View; anyone else, the client and PM included, does not see P3b.3. Download the PDF: it holds the picture.`,
  },
  {
    screen: "P4.1a Morphological Matrix (Main Fxns), as the AE (RDP-229)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P4.1a`,
    expect: `On ${testProjectName("Tier_1", "P4.1a")}, where P3b.3 is locked, WB05 lists P4.1a after the P3b folder, loose, open for the AE; a Tier 3 project has no P4.1a. The Morphological Matrix shows one row per P3b.1 function, FID 1 to 14, each name with its first word in bold and a lock, and no Add row or Remove. Each row's Principles and Organs starts on one empty option card, labelled with its FID and A ("2A"), with a Name box and "No picture yet" with Open canvas. Add option adds 2B, 2C and on, side by side, wrapping; on a phone each function is a card with its options stacked. Open canvas opens the full-screen canvas: draw or insert an image, Save and close, and the card shows a thumbnail with Edit. Remove an option with a picture: it asks "Remove option 2B?" first, and the letters after it move up. Submit with an option that has no name: refused under the row with "Option 2B needs a name". Name every option and Submit: the HE is told in the app and by email. Download the PDF: each function is a row, each option a card with its label, name and picture.`,
  },
  {
    screen: "P4.1a Morphological Matrix (Main Fxns), as the HE (RDP-229)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.1a`,
    expect: `On ${MATRIX_SUBMITTED_PROJECT}, the AE submitted P4.1a: FID 1 "Hand", FID 2 with options 2A to 2E, "Slice Thickness A" to "E", each with a picture, FID 3 "Start Machine A" to "C", and one option for each other function. Each picture's View opens it full screen to zoom and pan only. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back. Approve: P4.1a reads Locked. Or Send back with a reason: it goes back to the AE as a draft. The LE and CR can read it and open the pictures; anyone else, the client and PM included, does not see P4.1a. Download the PDF: the matrix with every option's picture.`,
  },
  {
    screen: "P4.1b Morphological Matrix (Evoked Fxns), as the AE (RDP-230)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P4.1b`,
    expect: `On ${testProjectName("Tier_1", "P4.1b")}, where P4.1a is locked, WB05 lists P4.1b after P4.1a, loose, open for the AE; a Tier 3 project has no P4.1b. The Morphological Matrix shows one row per P3b.2 evoked function, EFID 1, "Hold Meat" with "Hold" in bold and a lock, and no Add row or Remove. Its Principles and Organs starts on one empty option card, labelled 1A, with a Name box and "No picture yet" with Open canvas. Add option adds 1B, 1C and on, side by side, wrapping; on a phone the row is a card with its options stacked. Open canvas opens the full-screen canvas: draw or insert an image, Save and close, and the card shows a thumbnail with Edit. Remove an option with a picture: it asks "Remove option 1B?" first, and the letters after it move up. Submit with an option that has no name: refused under the row with "Option 1B needs a name". Name every option and Submit: the HE is told in the app and by email. Download the PDF: each evoked function is a row, each option a card with its label, name and picture.`,
  },
  {
    screen: "P4.1b Morphological Matrix (Evoked Fxns), as the HE (RDP-230)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.1b`,
    expect: `On ${EVOKED_MATRIX_SUBMITTED_PROJECT}, the AE submitted P4.1b: EFID 1 "Hold Meat" with options 1A to 1C, "Spiked carriage", "Spring clamp" and "Gravity feed tray", each with a picture, and a remark. Each picture's View opens it full screen to zoom and pan only. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back. Approve: P4.1b reads Locked. Or Send back with a reason: it goes back to the AE as a draft. The LE and CR can read it and open the pictures; anyone else, the client and PM included, does not see P4.1b. Download the PDF: the matrix with every option's picture.`,
  },
  {
    screen: "P4.2a Concept Synthesis (Main Fxns), as the AE (RDP-231)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P4.2a`,
    expect: `On ${testProjectName("Tier_1", "P4.2a")}, where P4.1b is locked and P4.1a is locked, WB05 lists P4.2a after P4.1b, loose, open for the AE; a Tier 3 project has no P4.2a. The Concept Synthesis (Main Functions) grid shows one row per P3b.1 function in FID order, each name with its first word in bold and a lock, and no Add row or Remove. Concept A is shown. For each function, the pick lists that function's P4.1a principles and organs, labelled like "2B Slice Thickness B". Pick an option: the drawing canvas starts with that option's P4.1a picture (or blank if none) and can be edited here without changing P4.1a. Change the pick after editing the canvas: it asks "Replace your changes with 2C's picture?" before replacing; if the canvas was not edited, it replaces automatically. Add concept adds Concept B, C and on; remove a concept asks first and the letters move up. On a phone, a concept switcher (A, B, C...) shows one concept at a time as a list of functions. Submit needs at least one concept and a pick for every function in every concept, naming the concept and function. Submit tells the HE in the app and by email. Download the PDF: a grid with each cell's pick and picture; concepts run across the page and continue on the next page if there are many.`,
  },
  {
    screen: "P4.2a Concept Synthesis (Main Fxns), as the HE (RDP-231)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.2a`,
    expect: `On ${CONCEPT_SYNTHESIS_SUBMITTED_PROJECT}, the AE submitted P4.2a with Concepts A, B and C for the main functions. Each cell shows the picked P4.1a option and its picture. View opens a picture full screen to zoom and pan only. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back. Approve: P4.2a reads Locked. Or Send back with a reason: it goes back to the AE as a draft. The LE and CR can read it and open the pictures; anyone else, the client and PM included, does not see P4.2a. Download the PDF: the grid with every concept's picks and pictures.`,
  },
  {
    screen: "P4.2b Concept Synthesis (Evoked Fxns), as the AE (RDP-232)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P4.2b`,
    expect: `On ${testProjectName("Tier_1", "P4.2b")}, where P4.2a is locked with Concepts A, B and C, WB05 lists P4.2b after P4.2a, loose, open for the AE; a Tier 3 project has no P4.2b. The Selected Function Principles or Organs for Evoked Synthesis grid shows one row, "1 · Hold Meat" (first word in bold, with a lock), and columns Concept A, B and C, the same as P4.2a. There is no Add concept, no Remove and no Add row. For each concept the pick lists P4.1b's options for Hold Meat, such as "1A Spiked carriage" and "1B Spring clamp". Pick 1A, 1B and 1A across the concepts: each canvas starts with that option's P4.1b picture and can be edited here without changing P4.1b; changing an edited pick asks before replacing the picture. On a phone, a concept switcher (A, B, C) shows one concept at a time. Submit with an empty cell is refused, naming the concept and "1 · Hold Meat". A full grid submits and tells the HE in the app and by email. Download the PDF: the grid with each cell's pick and picture.`,
  },
  {
    screen: "P4.2b Concept Synthesis (Evoked Fxns), as the HE (RDP-232)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.2b`,
    expect: `On ${EVOKED_CONCEPT_SYNTHESIS_SUBMITTED_PROJECT}, the AE submitted P4.2b with "1 · Hold Meat" picked as 1A Spiked carriage, 1B Spring clamp and 1A Spiked carriage for Concepts A, B and C, each with its picture. View opens a picture full screen to zoom and pan only. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back. Approve: P4.2b reads Locked. Or Send back with a reason: it goes back to the AE as a draft. The LE and CR can read it and open the pictures; anyone else, the client and PM included, does not see P4.2b. Download the PDF: the grid with every concept's picks and pictures.`,
  },
  {
    screen: "P4.3 Believe Evaluation Matrix, as the AE (RDP-233)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P4.3`,
    expect: `On ${testProjectName("Tier_1", "P4.3")}, where P4.2b is locked and P4.2a holds Concepts A, B and C, WB05 lists P4.3 after P4.2b, loose, open for the AE; a Tier 3 project has no P4.3. EVALUATION CRITERIA shows the ten criteria, from "Are the material properties, modulus of elasticity…" to "Are the system's interfaces (HS,TS,) intuitive, standardized and compatible?", and three synthesis groups, Synthesis 1 · Concept A to Synthesis 3 · Concept C, each with Knowledge, Confidence and Believe, and a Total Believe Score under them. Synthesis 1 to 3 have no Remove. Type K 0.8 and C 0.8: Believe reads 0.68 at once, with no formula anywhere; typing 1.2 or "abc" does nothing. Add synthesis adds Synthesis 4 and a fourth DECISION SUMMARY row; once something is typed in it, Remove asks first. The DECISION SUMMARY shows each synthesis's Believe Score and its Risk, such as "Promising but needs validation" for 0.68, with a Decision (Selected, Not Selected) and Remarks. CONTROL CHECKPOINTS lists the five checkpoints, "Approval: Must be approved before P4.4" last, each with a Responsible to pick from the project's people. Submit is refused while a score, a Decision, Remarks or a Responsible is missing, or unless exactly one synthesis is Selected. On a phone, a synthesis switcher shows one synthesis at a time. A full sheet submits and tells the HE in the app and by email.`,
  },
  {
    screen: "P4.3 Believe Evaluation Matrix, as the HE (RDP-233)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.3`,
    expect: `On ${BELIEVE_SUBMITTED_PROJECT}, the AE submitted P4.3 with the sample's scores for Synthesis 1 · Concept A to Synthesis 3 · Concept C. Their Total Believe Scores read 0.67, 0.65 and 0.64, all "Promising but needs validation", and Concept A is Selected with the sample's remarks. Everything reads as text. The HE sees Approve and Send back: Approve locks P4.3, and Send back with a reason returns it to the AE as a draft. The LE and CR can read it; anyone else, the client and PM included, does not see P4.3. Download the PDF: one table per synthesis with its scores, Believe values and total, then the Decision Summary with Risk and the Control Checkpoints, and no formula.`,
  },
  {
    screen: "P4.4a Topology in Principles, as the AE (RDP-234)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P4.4a`,
    expect: `On ${testProjectName("Tier_1", "P4.4a")}, where P4.3 is locked with Synthesis 1 · Concept A Selected, WB05 lists P4.4a after P4.3, loose, open for the AE; a Tier 3 project has no P4.4a. TIPID reads TIP-1. SYNTHESIS No starts on Synthesis 1 · Concept A and lists P4.3's syntheses, Synthesis 1 · Concept A to Synthesis 3 · Concept C; choose Synthesis 2 · Concept B and "Not the concept selected in P4.3" shows under it. Open canvas opens P3a.3's full-screen canvas: draw or upload a picture, save, and the page shows it; reopen it to edit. There is one canvas, with no Add and no Delete. Submit with an empty canvas is refused. Tick Not required: the canvas hides and a required Reason shows; untick it and the drawing is back. Not required without a reason is refused at submit. A full sheet submits and tells the HE in the app and by email.`,
  },
  {
    screen: "P4.4a Topology in Principles, drawn, as the HE (RDP-234)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.4a`,
    expect: `On ${TOPOLOGY_SUBMITTED_PROJECT}, the AE submitted P4.4a for Synthesis 1 · Concept A, TIP-1, with the topology drawn on the canvas. View opens it full screen to zoom and pan only. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back: Approve locks P4.4a, and Send back with a reason returns it to the AE as a draft. The LE and CR can read it; anyone else, the client and PM included, does not see P4.4a. Download the PDF: the TIPID and synthesis, then the canvas.`,
  },
  {
    screen: "P4.4a Topology in Principles, not required, as the HE (RDP-234)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.4a`,
    expect: `On ${TOPOLOGY_SKIPPED_PROJECT}, the AE submitted P4.4a for Synthesis 1 · Concept A marked Not required, with the reason "The selected concept keeps the topology of the existing manual slicer, so no new layout is needed." No canvas shows. The HE writes Review Comments and approves it the same way, or sends it back. Download the PDF: the TIPID and synthesis, Not required and the reason, and no canvas.`,
  },
  {
    screen: "P4.4b Topology in Iconic Representation, as the AE (RDP-235)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P4.4b`,
    expect: `On ${testProjectName("Tier_1", "P4.4b")}, where P4.4a is locked for Synthesis 1 · Concept A, WB05 lists P4.4b after P4.4a, loose, open for the AE; it opens the same once a P4.4a marked Not required locks, and a Tier 3 project has no P4.4b. Concept reads Synthesis 1 · Concept A and cannot be typed in, TOPID reads TOP-1, and the Key is empty with the hint "A = Slice Thickness". Open canvas opens P3a.3's full-screen canvas: draw or upload a picture, save, and the page shows it; reopen it to edit. There is one canvas, with no Add and no Delete. Submit without a key or with an empty canvas is refused, naming each. Type the sample's key (A = Slice Thickness, B = Switch, C = Feed Blade to Meat, D = Blade), draw, and submit: it tells the HE in the app and by email.`,
  },
  {
    screen: "P4.4b Topology in Iconic Representation, as the HE (RDP-235)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.4b`,
    expect: `On ${ICONIC_SUBMITTED_PROJECT}, the AE submitted P4.4b for Synthesis 1 · Concept A, TOP-1, with the sample's key, A = Slice Thickness to D = Blade, and the icons drawn on the canvas. View opens it full screen to zoom and pan only. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back: Approve locks P4.4b, and Send back with a reason returns it to the AE as a draft. The LE, LD and CR can read it; anyone else, the client and PM included, does not see P4.4b. Download the PDF: the concept, TOPID and key, then the canvas.`,
  },
  {
    screen: "P4.5a Function-Ranged Organ Structure, as the AE (RDP-236)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P4.5a`,
    expect: `On ${testProjectName("Tier_1", "P4.5a")}, where P4.4b is locked, WB05 lists P4.5a after P4.4b, loose, open for the AE; a Tier 3 project has no P4.5a. It starts with ORG-1, empty, and the functions from P3b.1 and P3b.2 listed under "Functions not in any organ". Add two more organs (ORG-2, ORG-3), pick functions for each from the Function ID Groups multi-pick (showing the ID and the function name), write a Description for each, and draw the organ structure on the one canvas. There is no way to add a second canvas. Picked functions leave the "not in any organ" list. Submit with an organ missing a function or Description, or with an empty canvas, is refused naming what's missing. Deleting ORG-2 asks first and renumbers the old ORG-3 to ORG-2. A full sheet submits and tells the HE in the app and by email.`,
  },
  {
    screen: "P4.5a Function-Ranged Organ Structure, as the HE (RDP-236)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.5a`,
    expect: `On ${ORGAN_STRUCTURE_SUBMITTED_PROJECT}, the AE submitted P4.5a with three organs (slice thickness, the switch, and feeding meat to the blade), each with its picked functions and Description, and the organ structure drawn on the canvas. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back: Approve locks P4.5a, and Send back with a reason returns it to the AE as a draft. The LE, LD and CR can read it; anyone else, the client and PM included, does not see P4.5a. Download the PDF: every organ with its ID, functions (ID and name) and Description, then the canvas, then the Review Comments.`,
  },
  {
    screen: "P4.5b Final Organ Structure & Variants, as the LE (RDP-237)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P4.5b`,
    expect: `On ${testProjectName("Tier_1", "P4.5b")}, where P4.5a is locked, WB05 lists P4.5b after P4.5a, loose, open for the LE; a Tier 3 project has no P4.5b. It shows three blocks, one per P4.3 synthesis, Synthesis 1 · Concept A to Synthesis 3 · Concept C, with ORGID 1 to 3, which can be changed, and Synthesis 1 marked Selected. The synthesis and its decision cannot be typed in, and there is no Add row and no Remove. Each block has one canvas: Open canvas opens P3a.3's full-screen canvas to draw or upload a picture, and the block shows it once saved. Submit with a block's canvas empty or its Notes blank is refused on that block. Draw on each, write the Notes and submit: it tells the HE in the app and by email.`,
  },
  {
    screen: "P4.5b Final Organ Structure & Variants, as the HE (RDP-237)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P4.5b`,
    expect: `On ${FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT}, the LE submitted P4.5b with three blocks, Synthesis 1 · Concept A marked Selected, each with ORGID 1 to 3, its canvas drawn and the sample's Notes ("The operator selects the required slice thickness by installing a solid wooden spacer block ..."). View opens each canvas full screen to zoom and pan only. The HE writes Review Comments, which save as they are typed, and sees Approve and Send back: Approve locks P4.5b, and Send back with a reason returns it to the LE as a draft. The AE, LD, QA, CR and PM can read it. Download the PDF: each synthesis's title, decision and ORGID, its canvas and Notes, then the Review Comments.`,
  },
  {
    screen: "P4.5b Final Organ Structure & Variants, as the client (RDP-237)",
    loginAs: "Client",
    email: client.email,
    path: (id) => `/projects/${id}/tools/P4.5b`,
    expect: `On ${FINAL_ORGAN_STRUCTURE_SUBMITTED_PROJECT}, while P4.5b is submitted, the client sees nothing of it. Once the HE approves it, the client reads every block, its canvas view only, and the Review Comments.`,
  },
  {
    screen: "P5a.1 Constructional Requirements, as the LE (RDP-238)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P5a.1`,
    expect: `On ${testProjectName("Tier_1", "P5a.1")}, where P4.5b is locked, WB05 lists P5a.1 in the P5a folder, open for the LE; a Tier 3 project has no P5a.1. The table starts with one empty row, RQN 1. For each row the LE picks the constructional group or part, writes the requirement, and picks the related functions from the locked P3b.1 (shown as their FID and name). Picking the first function fills Name with that function's name; typing a name of their own keeps it when the functions change. Add row adds another requirement and Remove asks first, then the RQNs renumber. Submit with any row missing a group, requirement, function or name is refused, naming the RQN. The HE's Review Notes stay greyed out for the LE. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P5a.1 Constructional Requirements, as the HE (RDP-238)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P5a.1`,
    expect: `On ${CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT}, the LE submitted P5a.1 with the sample's rows (Meat Holding Assembly / FID1 "Load meat on system", Slice Thickness Adjustment Assembly / FID2 "Set thickness of Slice", Safety Assembly / FID3, FID4, FID5 "Operator Safety"). The HE writes Review Notes, which save as they are typed, and sees Approve and Send back: Approve locks P5a.1, and Send back with a reason returns it to the LE as a draft. The PM, AE, QA and CR can read it; everyone else, including the client, cannot see it. Download the PDF: the requirements table with the functions as their IDs and names, then the Review Notes.`,
  },
  {
    screen: "P5a.2 Detailed Constructional Requirements, as the LE (RDP-239)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P5a.2`,
    expect: `On ${testProjectName("Tier_1", "P5a.2")}, where P5a.1 is locked, WB05 lists P5a.2 in the P5a folder, open for the LE; a Tier 3 project has no P5a.2. The table starts with P5a.1's rows, Group/Part and Requirement filled in and editable. For each row the LE picks the Category, picks the Class (P1.4's list plus Maintainability), writes the Tolerances, picks the Priority (F/S/W) and writes the Analysis method. Add row adds another requirement and Remove asks first, then the RQNs renumber. Submit with any row missing a column is refused, naming the RQN. Editing a copied Requirement here leaves P5a.1 unchanged. The six reference PDFs (P1.1 to P1.6) open from the page. The HE's Review Notes stay greyed out for the LE. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P5a.2 Detailed Constructional Requirements, as the HE (RDP-239)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P5a.2`,
    expect: `On ${DETAILED_CONSTRUCTIONAL_REQUIREMENTS_SUBMITTED_PROJECT}, the LE submitted P5a.2 with the sample's rows (Meat Holding Assembly / Functional / Structural / Deflection ≤ 1 mm / F; Slice Thickness Adjustment Assembly / Functional / Performance / 80 % conversion rate / W; Safety Assembly / Safety / Safety). The HE writes Review Notes, which save as they are typed, and sees Approve and Send back: Approve locks P5a.2, and Send back with a reason returns it to the LE as a draft. The PM, AE, QA and CR can read it; everyone else, including the client, cannot see it. Download the PDF: the requirements table, then the Review Notes (the reference PDFs are not repeated).`,
  },
  {
    screen: "P5a.3 Constructional Concept & Math Models, as the AE (RDP-262)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P5a.3`,
    expect: `On ${testProjectName("Tier_1", "P5a.3")}, where P5a.2 is locked, WB05 lists P5a.3 in the P5a folder, open for the AE; a Tier 3 project has no P5a.3. Under "P5.2 — Establish rough constructional structure as preliminary layout" the table starts with one empty variant, V1. For each variant the AE writes the Variant Title and the Mathematical Model (several lines, such as "Blade Speed: N=(2πT/60P)" / "Cutting Speed: V=πDN/60"), and draws the Layout canvas. Add row adds a blank variant with no canvas, and Remove asks first, then the IDs renumber V1, V2, V3. A removed variant takes its own canvas with it, and the variant that moves up keeps its canvas. Submit with a variant missing its title, model or canvas is refused, naming V1, V2 and so on. The HE's Review Notes stay greyed out for the AE. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P5a.3 Constructional Concept & Math Models, as the HE (RDP-262)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P5a.3`,
    expect: `On ${CONSTRUCTIONAL_CONCEPT_SUBMITTED_PROJECT}, the AE submitted P5a.3 with the sample's four variants: V1 Horizontal Bench-Top Layout, V2 Side-Mounted Motor Layout, V3 Direct-Drive Vertical Layout and V4 Worm-Gear Bench Layout, each with its mathematical model and a drawn Layout canvas, which opens full screen to zoom and pan only. The HE writes Review Notes, which save as they are typed, and sees Approve and Send back: Approve locks P5a.3, and Send back with a reason returns it to the AE as a draft. The LE, LD and CR can read it; the PM, QA and everyone else, including the client, cannot see it. Download the PDF: each variant's V number, title, model and canvas, then the Review Notes.`,
  },
  {
    screen: "P5a.4 Elaborate Constructional Structure, as the AE (RDP-263)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P5a.4`,
    expect: `On ${testProjectName("Tier_1", "P5a.4")}, where P5a.3 is locked, WB05 lists P5a.4 in the P5a folder, open for the AE. The Requirement Reference (P5a.2) and Mathematical Model Ref (P5a.3) show above the form. The table starts with one block per different P5a.1 Constructional Group/Part (Meat Holding Assembly, Slice Thickness Adjustment Assembly, Safety Assembly), each with one empty dimension row (SN 1). The AE can rename a group, add or delete groups (delete asks first), and add or delete dimension rows inside a group (delete asks first; SNs renumber). Each dimension row needs a Dimension and Functions. Each group needs a Construction group concept drawing. Submit with a missing group name, missing dimension, or missing canvas is refused, naming the group. The HE's Review Notes stay greyed out for the AE. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P5a.4 Elaborate Constructional Structure, as the HE (RDP-263)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P5a.4`,
    expect: `On ${CONSTRUCTIONAL_STRUCTURE_SUBMITTED_PROJECT}, the AE submitted P5a.4 with the three P5a.1 groups (Meat Holding Assembly, Slice Thickness Adjustment Assembly, Safety Assembly), each with numbered dimensions and a Construction group concept canvas that opens full screen to zoom and pan only. The HE writes Review Notes and sees Approve and Send back: Approve locks P5a.4, and Send back with a reason returns it to the AE as a draft. The LE, LD and CR can read it; the PM, QA and everyone else, including the client, cannot see it. Download the PDF: each group with its dimensions and concept canvas, then the Review Notes.`,
  },
  {
    screen: "P5a.5 Preliminary Constructional Layout, as the AE (RDP-264)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P5a.5`,
    expect: `On ${testProjectName("Tier_1", "P5a.5")}, where P5a.4 is locked, WB05 lists P5a.5 in the P5a folder, open for the AE. The Requirement Reference (P5a.2) and Mathematical Model Ref (P5a.3) show above the form. The table starts with one block per P5a.4 group in order (Meat Holding Assembly, Slice Thickness Adjustment Assembly, Safety Assembly, Frame Assembly), each with an empty Preliminary Layout with Dimensions and Parts canvas. The AE can rename a group, add or delete groups (delete asks first), and draw each layout. Submit with a missing group name or missing canvas is refused, naming the group. The HE's Review Notes stay greyed out for the AE. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P5a.5 Preliminary Constructional Layout, as the HE (RDP-264)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P5a.5`,
    expect: `On ${PRELIMINARY_LAYOUT_SUBMITTED_PROJECT}, the AE submitted P5a.5 with the four P5a.4 groups, each with a Preliminary Layout with Dimensions and Parts canvas that opens full screen to zoom and pan only. The HE writes Review Notes and sees Approve and Send back: Approve locks P5a.5, and Send back with a reason returns it to the AE as a draft. The LE, LD and CR can read it; the PM, QA and everyone else, including the client, cannot see it. Download the PDF: each group with its layout canvas, then the Review Notes.`,
  },
  {
    screen: "P5b.1 Definitive Constructional Layout, as the AE (RDP-265)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P5b.1`,
    expect: `On ${testProjectName("Tier_1", "P5b.1")}, where P5a.5 is locked, WB05 lists P5b.1 in the P5b folder, open for the AE. The Requirement Reference (P5a.2) and Mathematical Model Ref (P5a.3) show above the form. The table starts with one block per P5a.5 group in order (Meat Holding Assembly, Slice Thickness Adjustment Assembly, Safety Assembly, Frame Assembly), each with an empty Definitive Constructional Structure canvas. The AE can rename a group, add or delete groups (delete asks first), and draw each layout. Submit with a missing group name or missing canvas is refused, naming the group. The HE's Review Notes stay greyed out for the AE. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P5b.1 Definitive Constructional Layout, as the HE (RDP-265)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P5b.1`,
    expect: `On ${DEFINITIVE_LAYOUT_SUBMITTED_PROJECT}, the AE submitted P5b.1 with the four P5a.5 groups, each with a Definitive Constructional Structure (3D Sketches and parts decomposition for CAD Modelling) canvas that opens full screen to zoom and pan only. The HE writes Review Notes and sees Approve and Send back: Approve locks P5b.1, and Send back with a reason returns it to the AE as a draft. The PM, LE, LD and CR can read it; the client and everyone else cannot see it. Download the PDF: each group with its canvas, then the Review Notes.`,
  },
  {
    screen: "P5b.2 Part Definitive Specification, as the AE (RDP-266)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P5b.2`,
    expect: `On ${testProjectName("Tier_1", "P5b.2")}, where P5b.1 is locked, WB05 lists P5b.2 in the P5b folder, open for the AE. It starts with one empty part block with one empty failure mode row (SN 1). The AE can fill the part fields, draw the part sketch, add/delete failure modes (delete asks first, SNs renumber), and add/delete part blocks (delete asks first). Each block is headed by its CAD File Name, or "Part N" until typed. Submit with a missing required field, missing sketch, or no failure mode is refused, naming the part. CAD Project Name and Tolerance Notes can be left empty. The HE's Review Notes stay greyed out for the AE. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P5b.2 Part Definitive Specification, as the HE (RDP-266)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P5b.2`,
    expect: `On ${PART_SPECIFICATION_SUBMITTED_PROJECT}, the AE submitted P5b.2 with three parts (Base Frame MS-FR-001, Worktable MS-WT-001, Guide Rails MS-GR-001), each with fields, a part sketch canvas that opens full screen to zoom and pan only, and numbered failure modes. The HE writes Review Notes and sees Approve and Send back: Approve locks P5b.2, and Send back with a reason returns it to the AE as a draft. The PM, LE, LD and CR can read it; the client and everyone else cannot see it. Download the PDF: each part with its fields, sketch and failure modes, then the Review Notes.`,
  },
  {
    screen: "P6.1 CAD Part List & Master BOM, as the AE (RDP-267)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P6.1`,
    expect: `On ${testProjectName("Tier_1", "P6.1")}, where P5b.2 is locked, WB05 lists P6.1 open for the AE (loose in WB05, after P5b). The table starts with one row. The AE fills SN (auto), PART NAME, BELONGING SUB-ASSEMBLY (select from P5b.1 groups), SUB-ASSEMBLY LEVEL (Level 0-4), and optional Revision/Comments, and can add/delete rows (delete asks first). Submit with missing required fields is refused, naming the SN/row. The HE's Review Notes stay greyed out for the AE. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P6.1 CAD Part List & Master BOM, as the HE (RDP-267)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P6.1`,
    expect: `On ${CAD_PART_LIST_SUBMITTED_PROJECT}, the AE submitted P6.1 with 22 parts across the four P5b.1 sub-assemblies (levels 0-4). The HE writes Review Notes and sees Approve and Send back: Approve locks P6.1, and Send back with a reason returns it to the AE as a draft. The PM, LE, LD, QA and CR can read it; the client and everyone else cannot see it. Download the PDF: the parts table, then the Review Notes.`,
  },
  {
    screen: "P6.2 Assembly Hierarchy Tree, as the AE (RDP-268)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/P6.2`,
    expect: `On ${testProjectName("Tier_1", "P6.2")}, where P6.1 is locked, WB05 lists P6.2 open for the AE (loose in WB05, after P6.1). The table starts with one empty row (SN 1). The AE fills Level Zero and Level One (required) and can pick Level Two-Four only left-to-right from P6.1 sub-assemblies/parts; clearing a level clears the ones after it. Deleting a row asks first and renumbers SNs. Revision and Change Notes sit below the table. Submit tells the HE in the app and by email.`,
  },
  {
    screen: "P6.2 Assembly Hierarchy Tree, as the HE (RDP-268)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P6.2`,
    expect: `On ${ASSEMBLY_TREE_SUBMITTED_PROJECT}, the AE submitted P6.2 with one branch per part from the P6.1 sample. The HE writes Review Notes and sees Approve and Send back: Approve locks P6.2, and Send back with a reason returns it to the AE as a draft. The PM, LE, LD, QA and CR can read it; the client and everyone else cannot see it. Download the PDF: the tree table, then Revision, Change Notes and the Review Notes.`,
  },
  {
    screen: "D6.5.1 EDDMS Project Hub & Title, as the PM (RDP-277)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.5.1`,
    expect: `On ${testProjectName("Tier_1", "D6.5.1")}, where P6.2 is locked, Client review shows in the side tree with a Drafting folder holding D6.5.1, open for the PM. 1.0 shows the project's name as Title and Project, the PM as Manager, Tier 1 as Category, the request ID as Part Number, you as Designer and today as Creation Date; Company reads IMHO GEN and Cost Center R&D and BI. Subject starts as 3D Modeling & Manufacturing Documentation. Engineer lists only the project's LE and AE. 2.0 fixes Company Name and Drawing Format; the other four values start as the sheet's and can change. Key C starts with A and P, their templates editable. Type FB in Key A and 100 in Key B, then in Key D pick them, type A00 and Base Frame, and type MSL as Project Code: the file name reads MSL-FB-100-A00 Base Frame, with a Copy button. Modeler shows the person's initials. Removing FB from Key A clears the Key D pick. Submit with no Project Code or a missing deadline is refused, naming it; a full submit locks D6.5.1.`,
  },
  {
    screen: "D6.5.1 EDDMS Project Hub & Title, locked, as the LD (RDP-277)",
    loginAs: "LD",
    path: (id) => `/projects/${id}/tools/D6.5.1`,
    expect: `On ${EDDMS_HUB_SUBMITTED_PROJECT}, the PM submitted D6.5.1, which locked it: project code MSL, seven deadlines, two variants (MS, ST), five subsystems and ten file names, such as MSL-MS-100-A00 Frame Assembly, each with a Copy button that still works. Designer names the PM who submitted it. The LE, AE, LD and CR read it; the HE and the client cannot see it. Download the PDF: 1.0, 2.0 and the four key tables with the full file names.`,
  },
  {
    screen: "D6.5.2a Standard Component Data, as the LE (RDP-278)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D6.5.2a`,
    expect: `On ${testProjectName("Tier_1", "D6.5.2a")}, where D6.5.1 is locked, D6.5.2a sits after D6.5.1 in the Drafting folder, open for the LE with one empty row, Item ID 1.0. Fill in Fasteners, Bolts, Hex bolt, ISO 4017 grade 8.8, M8 M10 M12 and Yes, and upload a PNG or JPG in Image: a small preview shows, and clicking it opens the picture large. Add a second row (Item ID 2.0) with no Part Name: Submit is refused, naming Item ID 2.0. Removing a row asks first and renumbers the rest. A full submit locks D6.5.2a.`,
  },
  {
    screen: "D6.5.2a Standard Component Data, locked, as the LD (RDP-278)",
    loginAs: "LD",
    path: (id) => `/projects/${id}/tools/D6.5.2a`,
    expect: `On ${STANDARD_COMPONENTS_SUBMITTED_PROJECT}, the LE submitted D6.5.2a, which locked it: four components, Item IDs 1.0 to 4.0, each with a picture (a hex bolt, a bearing, an angle iron and a castor) that opens large. The PM, AE, LD, HE and CR read it; the client cannot see it. Download the PDF: the table with each picture as a thumbnail.`,
  },
  {
    screen: "D6.5.2 Master Model Decomposition, as the LE (RDP-279)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D6.5.2`,
    expect: `On ${testProjectName("Tier_1", "D6.5.2")}, where D6.5.2a is locked, D6.5.2 sits after it in the Drafting folder, open for the LE and already holding one row per sub-assembly and part of P6.2's tree: Frame Assembly, Frame Assembly / Base Frame, Frame Assembly / Worktable, Slice Thickness Adjustment Assembly and its Guide Rail (2x), with Hierarchy Level filled in and the two assemblies marked Sub-Assembly. Fill in each Part Number, description and material and pick each Category Type; add a row with a Level 5 under one. Leaving a Material Spec empty, or typing one Part Number on two rows, stops Submit, naming the Item IDs. A full submit locks D6.5.2.`,
  },
  {
    screen: "D6.5.2 Master Model Decomposition, locked, as the LD (RDP-279)",
    loginAs: "LD",
    path: (id) => `/projects/${id}/tools/D6.5.2`,
    expect: `On ${MASTER_MODEL_SUBMITTED_PROJECT}, the LE submitted D6.5.2, which locked it: five items from MSL-MS-100-A00 Frame Assembly Weldment to MSL-MS-200-P03 Guide Rail, each with its levels, part number, description and material. The PM, AE, LD, HE and CR read it; the client cannot see it. Download the PDF: the table.`,
  },
  {
    screen: "D6.5.3 Drafting Execution Engine, as the AE (RDP-280)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/D6.5.3`,
    expect: `On ${testProjectName("Tier_1", "D6.5.3")}, where D6.5.2 is locked, D6.5.3 sits after it in the Drafting folder, open for the AE with one row per D6.5.2 item: Frame Assembly, Base Frame, Worktable, Slice Thickness Adjustment Assembly and Guide Rail (2x), their names fixed, every phase Pending and Overall Status "Not Started". Set a row's seven phases to Done or N/A: it reads "Ready for QA"; set one back to WIP: "In Progress". Add a row, type its name, and delete it (it asks first); the five rows from D6.5.2 have no delete. Submit with a row still In Progress is refused, naming its Item ID. With every row Ready for QA and an Assignee, Priority and QA Reviewer on each, Submit locks D6.5.3.`,
  },
  {
    screen: "D6.5.3 Drafting Execution Engine, locked, as the LD (RDP-280)",
    loginAs: "LD",
    path: (id) => `/projects/${id}/tools/D6.5.3`,
    expect: `On ${DRAFTING_EXECUTION_SUBMITTED_PROJECT}, the AE submitted D6.5.3, which locked it: five components drafted by Fiifi Acquah and checked by Nii Lamptey, each "Ready for QA". The PM, LE, LD and CR read it; the client cannot see it. Download the PDF: the table with each Overall Status.`,
  },
  {
    screen: "D6.5.4 Final QA & Drawing Review, as the LD (RDP-281)",
    loginAs: "LD",
    path: (id) => `/projects/${id}/tools/D6.5.4`,
    expect: `On ${testProjectName("Tier_1", "D6.5.4")}, where D6.5.3 is locked, D6.5.4 sits last in the Drafting folder, open for the LD with one row whose Review Date is today. Dwg/Cmpt name lists D6.5.3's components (Frame Assembly to Guide Rail (2x)). Pick Pass: Issue Status becomes Closed; pick Fail: Pending Fix. Fill the row and save: Auditor Sign-off shows NL after a reload. Add a row and delete it (it asks first). Submit with a Fail still Pending Fix is refused, naming the drawing and focus area; set it Closed and Submit: the HE is told in the app and by email.`,
  },
  {
    screen: "D6.5.4 Final QA & Drawing Review, waiting for the HE (RDP-281)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/D6.5.4`,
    expect: `On ${FINAL_QA_SUBMITTED_PROJECT}, the LD submitted D6.5.4 with four checks, each Closed and signed NL, one a Fail on Base Frame's dimensions. The HE sees Approve and Send back: Approve locks D6.5.4; Send back asks for a reason and returns it to the LD. The LE, who holds RA on the sheet, only reads it, as do the client, PM, AE and CR. Download the PDF: the log, with Pass in green and Fail in red.`,
  },
  {
    screen: "D6.1 Client Delivery Transmittal, as the PM (RDP-282)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.1`,
    expect: `On ${testProjectName("Tier_1", "D6.1")}, where D6.5.4 is locked, D6.1 sits in a new Client feedback folder below Drafting, as "D6.1 · Round 1". It opens for the PM with Sent To as the client's email, the script filled in with the client, the project and the PM, and the sheet's three files, which have no delete. Attach a file to the first two rows with a File Format, mark all three QA Verified, and leave one No: Send package is refused, naming the file. Mark it Yes: Send package emails the client the script with the two files, locks D6.1 and fills in Date Sent, Sent By and Link to Sent Email.`,
  },
  {
    screen: "D6.1 Client Delivery Transmittal, as the client (RDP-282)",
    loginAs: "Client",
    email: client.email,
    path: (id) => `/projects/${id}/tools/D6.1`,
    expect: `On ${DELIVERY_SENT_PROJECT}, the PM sent D6.1. The client reads it as the email: the script, with the general arrangement drawing and the renders to open or download. Log in as the PM on the same project: TDP Access Confirmed reads "Yes, 19 Apr 2027". The LE and CR read the sheet; the PDF shows the metadata, the files, the script and the tracking.`,
  },
  {
    screen: "D6.5 Master Revision Log, as the PM (RDP-286)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.5`,
    expect: `On ${testProjectName("Tier_1", "D6.5")}, where D6.4 is locked, D6.5 sits after it in the Client feedback folder as "D6.5 · Round 1". It opens on one row per D6.3 comment (Source "D6.3 Meeting"), then one per D6.4 request ("D6.4 Form"), each Pending, numbered 2.1, 2.2. 1.0 shows the PM, the project and client, Total Revisions Logged and Open Revisions, which follow the rows once saved. Add a "Scope Revision Sheet" row and set statuses; removing a row asks first. Submit with the 3.0 answer No is refused, naming it; Yes and signed, it locks.`,
  },
  {
    screen: "D6.5 Master Revision Log, as the LE (RDP-286)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D6.5`,
    expect: `On ${REVISION_LOG_SIGNED_PROJECT}, the PM signed D6.5 with the sheet's three revisions: Pending, Aborted and Approved, so 3 logged and 1 open. The LE reads it; the AE, LD and CR do too, and the client never sees it. The PDF shows the totals, the tracker and the signature.`,
  },
  {
    screen: "D6.6 Scope Assessment Report, as the PM (RDP-287)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.6`,
    expect: `On ${testProjectName("Tier_1", "D6.6")}, where D6.5 is locked, D6.6 sits after it in the Client feedback folder as "D6.6 · Round 1". 1.0 shows the PM, the project, the D2.12 contract and the round's D6.5 to open, and the totals of hours and cost impact. 2.0 starts on one row per D6.5 change that is not Rejected, numbered 2.1, 2.2, 2.3, with the change filled in. Fill in the sheet's rows (24 h and GHS 4,500 Change Order Required; 0.5 h Execute Revision; -40 h Execute Scope Reduction): the totals read -15.5 and 4,500 once saved. Answer the Change Order question No and Submit: it is refused, naming the Change Order row. Answer Yes and 4.0 Yes: it submits and the LE is told.`,
  },
  {
    screen: "D6.6 Scope Assessment Report, as the LE (RDP-287)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D6.6`,
    expect: `On ${SCOPE_ASSESSMENT_SUBMITTED_PROJECT}, the PM submitted D6.6 with the sheet's three changes, one Change Order Required. The LE reads it and signs, which locks it and fills in the Date, or sends it back to the PM with a reason. The AE, LD and CR read it; the client never sees it. The PDF shows the metadata with the totals, the table, the 3.0 and 4.0 answers and the signature.`,
  },
  {
    screen: "D6.7 Engineering Revision Tickets, as the PM (RDP-288)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.7`,
    expect: `On ${testProjectName("Tier_1", "D6.7")}, where D6.6 is locked, D6.7 sits after it in the Client feedback folder as "D6.7 · Round 1". 1.0 shows the PM, the day it was started, the round's D6.6 to open, the project and client, and Total Allocated Hours. 2.0 starts on one Pending ticket per D6.6 change marked Execute Revision or Execute Scope Reduction, numbered REV-01, REV-02, with the change and D6.6's hours. Pick Fiifi Acquah as an Assigned Engineer and save: he is told in the app which ticket is his. Removing a ticket asks first and renumbers the rest. Sign and Submit while a ticket is not Done: it is refused, naming the ticket.`,
  },
  {
    screen: "D6.7 Engineering Revision Tickets, as the LD (RDP-288)",
    loginAs: "LD",
    path: (id) => `/projects/${id}/tools/D6.7`,
    expect: `On ${testProjectName("Tier_1", "D6.7")}, once the PM has saved D6.7, the LD sees the tickets with only Status to change: every other cell reads as set, there is no Add row, no Remove and no Submit. Set each ticket to In Progress, then Done; it saves by itself. On ${REVISION_TICKETS_SIGNED_PROJECT}, the PM signed D6.7 with both tickets Done and both 3.0 answers Yes, which locked it. The LE, AE and CR read it; the client never sees it. The PDF shows the metadata with the total hours, the tickets, the 3.0 answers and the signature.`,
  },
  {
    screen: "D6.8 Revised Technical Data Package, as the AE (RDP-289)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/D6.8`,
    expect: `On ${testProjectName("Tier_1", "D6.8")}, where D6.7 is locked, D6.8 sits after it in the Client feedback folder as "D6.8 · Round 1". 1.0 shows the AE as Compiled By, today's date, New Package Version starting on v2.0 (it can be changed) and Previous Package v1.0. 2.0 starts on the sheet's four files, numbered 2.1 to 2.4, each on v2.0; their descriptions cannot be changed or removed, and Add row adds more. 3.0 asks whether all older v1.0 files are in the Archive folder. Sign and Submit while a file is missing or an answer is No: it is refused, naming the row or the question. On ${REVISED_TDP_SIGNED_PROJECT}, the AE signed D6.8 with all four files, which locked it; the PM, LE, LD, HE and CR read every row. The PDF shows the metadata, the files with their versions, both answers and the signature.`,
  },
  {
    screen: "D6.8 Revised Technical Data Package, as the client (RDP-289)",
    loginAs: "Client",
    email: client.email,
    path: (id) => `/projects/${id}/tools/D6.8`,
    expect: `On ${REVISED_TDP_SIGNED_PROJECT}, the client reads the locked D6.8 with three files: the Native CAD Assembly (Internal Only) row is not there, on screen or in the PDF.`,
  },
  {
    screen: "D6.9 Revision QA Sign-off, as the LD (RDP-290)",
    loginAs: "LD",
    path: (id) => `/projects/${id}/tools/D6.9`,
    expect: `On ${testProjectName("Tier_1", "D6.9")}, where D6.8 is locked, D6.9 sits after it in the Client feedback folder as "D6.9 · Round 1". 1.0 shows the HE as Reviewing Officer, today's date, the project's name and Reference TDP, a preview of the round's D6.8. 2.0 starts on the sheet's four checks, numbered 2.1 to 2.4; their wording cannot be changed or removed, and Add row adds more. Status offers Pass in green and Fail in red. Mark a check Fail with no comment and Submit: it is refused, asking what failed. Answer Yes with a Fail, or No with every check Pass: it is refused. Mark a check Fail with a comment, answer No and Submit (the button reads Submit): D6.9 locks and says it was sent back to D6.8, and the AE is told in the app and by email. Or mark every check Pass, answer Yes and Submit for approval: the HE is asked to sign.`,
  },
  {
    screen:
      "D6.9 Revision QA Sign-off, a Fail sends D6.8 back, as the AE (RDP-290)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/D6.8`,
    expect: `On ${REVISION_QA_SENT_BACK_PROJECT}, the LD's D6.9 failed 2.2 (the hinge bracket clashes with the lid) and answered No, which locked it and sent D6.8 back: D6.8 is a draft again with the package as it was and the AE's signature cleared. Sign and Submit D6.8 again: it locks and D6.9 opens again for the LD for a fresh check, the failed one kept in its history. (A live send-back on the D6.9 test project also shows its reason on D6.8: "D6.9 sent it back: No. 2.x: <comment>".)`,
  },
  {
    screen: "D6.9 Revision QA Sign-off, as the HE (RDP-290)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/D6.9`,
    expect: `On ${REVISION_QA_SUBMITTED_PROJECT}, the LD submitted D6.9 with every check Pass and Yes; the bell says it waits for you. Read it without editing and press Sign on Head of Engineering Signature: Date fills in and D6.9 reads Locked. Or Send back with a reason: it goes back to the LD as a draft. The LE, PM, AE, CR and client read D6.9 without editing and cannot sign; anyone else does not see it. The PDF shows the metadata, the checklist with Pass in green and Fail in red, the 3.0 answer and the HE's signature.`,
  },
  {
    screen: "D7.1 Final CAD Bill of Materials, as the AE (RDP-293)",
    loginAs: "AE",
    path: (id) => `/projects/${id}/tools/D7.1`,
    expect: `On ${testProjectName("Tier_1", "D7.1")}, D6.11 is locked, so the side tree shows Procurement with D7.1 open. 1.0 shows you as Extracted By, today as the Extraction Date, a preview of the accepted D6.10 as Reference CAD Lock, and the project / client. 2.0 Raw materials (2.1…) and 3.0 Off-the-shelf components (3.1…) each start with one row and grow with Add row; Unit of Measure offers Pieces to Rolls. Give a component the same Part Number as a raw material and Submit: refused on both rows, naming the other. A quantity of 0 is refused. With 4.0 No, Submit is refused; with Yes it submits and the LE is told. The same tool opens on ${testProjectName("Tier_3", "D7.1")} once T3.D4.8a is locked.`,
  },
  {
    screen: "D7.1 Final CAD Bill of Materials, as the LE (RDP-293)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D7.1`,
    expect: `On ${BOM_SUBMITTED_PROJECT}, the AE submitted D7.1 with three raw materials and three bought-in parts. The LE reads it and presses Sign on Lead Engineer Signature, which approves and locks it, filling the Date; or sends it back to the AE with a reason. The client, PM, LD, HE, PO and CR read it; the PDF shows both tables and the signature.`,
  },
  {
    screen: "D6.11 Project Phase Closure Notice, as the PM (RDP-292)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.11`,
    expect: `On ${testProjectName("Tier_1", "D6.11")}, the client accepted round 1's D6.10. D6.11 sits last in the Client feedback folder, once, with no round. 1.0 shows you as Project Manager, the project's name, Closure Date filling in when you sign, and Client Sign-off Ref with a preview of the accepted D6.10. 2.0 lists the sheet's three tasks, the first for the Lead Engineer, each starting Pending; Add row adds another. 3.0 asks for the fabrication start date, the shop floor budget in GHS and the handover answer; 4.0 for the closure answer and your signature. Sign and Submit with a task Pending: refused, naming the task; with a No: refused. With every task Done and both Yes, D6.11 locks, the Closure Date and Date fill in, and the LE, AE, LD and CR are told Workbook 6 is closed.`,
  },
  {
    screen: "D6.11 Project Phase Closure Notice, as the LE (RDP-292)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/D6.11`,
    expect: `On ${PHASE_CLOSED_PROJECT}, the PM signed D6.11. The LE reads it, Locked: every task Done, fabrication starting 7 Jun 2027 on a GHS 85,000 budget, both answers Yes, signed 20 May 2027, with the Closure Date the same day. Every Workbook 6 tool is locked. The AE, LD and CR read it too; the client does not see it. The PDF shows every section.`,
  },
  {
    screen: "D6.10 Delivery & Acceptance Form, as the HE (RDP-291)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/D6.10`,
    expect: `On ${testProjectName("Tier_1", "D6.10")}, where D6.9 is locked, D6.10 sits after it in the Client feedback folder as "D6.10 · Round 1". 1.0 shows the project, the client, the PM as IMHOGEN Lead PM, Reference TDP Version with a preview of the round's D6.8, TDP Version D6.8 v2.0, and Date Dispatched says it fills in when sent. Authorized Client Signatory starts as the client contact. 2.0 shows the sheet's line and its four terms, the first naming Version v2.0, each editable. There is no Submit: clear the signatory and press Send to client, and it is refused, naming the signatory. Fill it and press Send to client: Date Dispatched fills in, the signatory and terms can no longer change, and the client is asked to sign in the app and by email. The HE cannot sign before the client.`,
  },
  {
    screen: "D6.10 Delivery & Acceptance Form, as the client (RDP-291)",
    loginAs: "Client",
    email: client.email,
    path: (id) => `/projects/${id}/tools/D6.10`,
    expect: `On ${ACCEPTANCE_SENT_PROJECT}, the HE sent D6.10; the dashboard lists it as waiting for your signature. Read the declaration and the TDP preview (without the internal-only Native CAD file). Either press Sign on Client Authorized Signature: Date fills in, Client Decision reads Accept and sign, and the HE is asked to countersign; then, as the HE, answer 4.0 Yes (Sign is refused while it is No) and Sign: D6.10 locks. Or press Request further revisions, type what still needs to change and Send to IMHOGEN: D6.10 locks with Client Decision Request further revisions and the reason, no signatures, and the PM and HE are told in the app and by email.`,
  },
  {
    screen: "D6.10 asked for revisions, round 2's D6.1, as the PM (RDP-291)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.1`,
    expect: `On ${ACCEPTANCE_REVISIONS_PROJECT}, the client asked for further revisions on round 1's D6.10. The side tree shows round 2's D6.1 open for you ("D6.1 · Round 2"), and round 1's records, D6.10 among them, stay readable under Round 1. D6.10 there reads Locked with the decision and the reason, and its PDF shows the metadata, the declaration as sent and the decision. The PM and CR read D6.10 without editing; the LD and others do not see it.`,
  },
  {
    screen: "D6.4 Client Feedback Form, as the client (RDP-285)",
    loginAs: "Client",
    email: client.email,
    path: (id) => `/projects/${id}/tools/D6.4`,
    expect: `On ${testProjectName("Tier_1", "D6.4")}, where D6.3 is locked, the client finds D6.4 after it in the Client feedback folder as "D6.4 · Round 1". 1.0 shows the project, the client organisation, the PM and the day the form went out, with Authorized Client Signatory starting as the client contact. 2.0 starts on one empty request row, numbered 2.1, and grows with Add row; Priority is High, Med or Low. Save, come back, then Sign and Submit: a row missing Priority is refused as "Request 2.1: Required". Submitted, D6.4 locks, Form Returned Date and Date fill in, and the PM is told.`,
  },
  {
    screen: "D6.4 Client Feedback Form, as the PM (RDP-285)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.4`,
    expect: `On ${FEEDBACK_SIGNED_PROJECT}, the client signed D6.4 with two requests: the Heating Chamber at High and the User Interface at Med. The PM reads it, with the sheet's authorization statement above the client's signature and both dates. The LE, LO and CR read it too; the PDF shows every section.`,
  },
  {
    screen: "D6.3 Presentation Meeting Minutes, as the PM (RDP-284)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.3`,
    expect: `On ${testProjectName("Tier_1", "D6.3")}, where D6.2 is locked, D6.3 sits after it in the Client feedback folder as "D6.3 · Round 1". It opens for the PM with Actual Date, Lead Presenter and Client Attendees Present taken from the round's D6.2, all editable, and Note Taker to pick from the project team. 2.0 starts on one empty comment row and grows with Add row, numbered 2.1, 2.2. 4.0 holds the sheet's two closing tasks, each the Project Manager's, with a Pending / Done status. Submit with a task Pending is refused, naming it; unsigned it is refused too. Signed with both Done, Submit locks D6.3 and fills the Date.`,
  },
  {
    screen: "D6.3 Presentation Meeting Minutes, as the client (RDP-284)",
    loginAs: "Client",
    email: client.email,
    path: (id) => `/projects/${id}/tools/D6.3`,
    expect: `On ${MINUTES_SIGNED_PROJECT}, the PM signed D6.3. The client reads the minutes: the meeting, the two comments with IMHOGEN's answers, Minor Tweaks Needed, no showstoppers, both closing tasks Done and the PM's signature with its date. The LE, AE, LD, LO and CR read it too; the PDF shows every section.`,
  },
  {
    screen: "D6.2 Presentation Meeting Invite & Agenda, as the PM (RDP-283)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D6.2`,
    expect: `On ${testProjectName("Tier_1", "D6.2")}, where D6.1 is locked, D6.2 sits after it in the Client feedback folder as "D6.2 · Round 1". It opens for the PM with Required Client Attendees as the client contact and the sheet's script with its four-point agenda, the client, project and PM filled in and [Date/Time] still in brackets. Send invite stays greyed out, saying what it needs, until 1.0 has a future date, a time, a platform and a Lead Presenter (anyone on the project). Send invite emails the client a 45-minute calendar invite, fills the date and time into the script and 3.0's Invite sent, and leaves D6.2 a draft. Change the time and send again: an updated invite to the same meeting. Submit with either 3.0 answer No is refused, naming it; with both Yes it locks D6.2.`,
  },
  {
    screen:
      "D6.2 Presentation Meeting Invite & Agenda, as the client (RDP-283)",
    loginAs: "Client",
    email: client.email,
    path: (id) => `/projects/${id}/tools/D6.2`,
    expect: `On ${PRESENTATION_SENT_PROJECT}, the PM sent D6.2 and submitted it. The client reads it as the invite email: Proposed Date, Time, Platform / Location, Lead Presenter and Required Client Attendees above the script and its agenda. The LE, AE, LD, LO and CR read the sheet; the PDF shows the metadata, the script as sent and the verification answers.`,
  },
  {
    screen: "WB05's P3a folder in the side tree, as the LE (RDP-224)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3a.2`,
    expect: `On ${testProjectName("Tier_1", "P3a.2")}, where P3a.1 is locked, the side tree opens Engineering design (WB05) and, inside it, the folder "P3a — Establish the transformation process", holding P3a.1 (locked) and P3a.2 (open). P1.1 to P1.6, P2.1 and P2.2 sit loose above the folder, each with its state mark and lock. Close and open the P3a folder: its two tools hide and show. On a project whose Workbook 5 has not reached P3a, the folder still shows, with its tools not open yet. An old link to a tool's CATK address, such as /projects/<id>/tools/CATK2.2, opens P3a.2.`,
  },
  {
    screen: "D3.10 phase unblock notice, as the FO (RDP-204)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.10`,
    expect: `On ${testProjectName("Tier_1", "D3.10")} (or ${RECEIPT_SENT_PROJECT}), where the FO sent 2.2's receipt at D3.9, D3.10 is open for the FO under Payments, with D3.10 · 2.2 Fabrication Milestone (Design Approval) above the sheet. 1.0: Project Request ID, Project / Client Name, Assigned Project Manager and Issuing Finance Officer are the system's; Notice Date says Filled in when D3.10 is submitted. 2.0: Invoice Cleared previews the approved invoice IMHO_INV26_001_ClientTestLtd.pdf; Amount Secured (GHS) shows D3.8's GHS 43,424.00; financial holds starts empty. 3.0: Phase Authorized to Begin starts on Phase 3: Final Handover (System Delivery) and can be changed; the budget starts empty. 4.0 holds the two fixed tasks, both Pending, whose task and assignee cannot be changed or removed; Add row adds rows of your own below them. Submit is refused while holds is Yes (The next phase stays locked while financial holds remain), while the tracking task or any added row is Pending, and while 5.0's authorization is not Yes, each with its own message. The PM's acknowledgement task is set by the signature, so leave it Pending. Answer No, mark the rest Done, answer Yes and Submit: Notice Date fills in. ${testProjectName("Tier_3", "D3.10")} works the same on Tier 3 (GHS 27,600.00). The HE and CR read D3.10 without editing; the client and everyone else do not see it.`,
  },
  {
    screen:
      "D3.10 phase unblock notice, as the PM signing as Head of Finance (RDP-204)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D3.10`,
    expect: `On ${UNBLOCK_SUBMITTED_PROJECT}, D3.10 for 2.2 is submitted and waits for the PM: there is no Approve button, only Sign on Head of Finance Signature and Send back. Sign: D3.10 approves and locks, the Date fills in, the PM's acknowledgement task reads Done, and the FO and HE are told in the app and by email that Phase 3: Final Handover (System Delivery) may start. Send back instead returns it to the FO as a draft with your reason, to change and submit again. On ${UNBLOCK_APPROVED_PROJECT}, D3.10 for 2.2 is already signed and locked.`,
  },
  {
    screen: "D3.9 payment receipt, as the FO (RDP-203)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.9`,
    expect: `On ${testProjectName("Tier_1", "D3.9")}, where the PM approved 2.2's reconciliation at D3.8 with GHS 43,424.00 cleared, D3.9 is open for the FO under Payments, with D3.9 · 2.2 Fabrication Milestone (Design Approval) above the sheet. 1.0: Project Request ID, Received From (Client) (${client.organisation}) and Amount Received (GHS) (GHS 43,424.00) are the system's; Receipt Number says Given when the receipt is first saved, then shows the next number, such as IMHO-REC26-002 (the seeded receipt holds 001); Date Issued says Filled in when the receipt is sent; Paid Against Invoice previews the approved invoice IMHO_INV26_001_ClientTestLtd.pdf; Payment Method starts on Bank Transfer and can be changed to Cheque, Mobile Money or Cash. 2.0 starts on the sheet's message with ${client.organisation}, GHS 43,424.00 and IMHO-INV26-001, the fourth paragraph finished, and can be changed. 3.0's three fields say Filled in when the receipt is sent. There is no Submit: press Send receipt and the client gets one email at the address 2.2's invoice went to, copied to the PM, with the subject IMHO GEN Receipt <number> - <project name>, your message and the receipt PDF attached. Date Issued fills in, 3.0 reads Yes with Time Sent and a Link to Sent Email that opens the saved email, D3.9 locks, and a Payment receipt box above the sheet offers View and Download of IMHO_REC26_<NNN>_ClientTestLtd.pdf: PAYMENT RECEIPT, the number, the date, ${client.organisation}, the project, IMHO-INV26-001 for Fabrication Milestone (Design Approval), the payment method and GHS 43,424.00. On ${RECEIPT_SENT_PROJECT}, D3.9 for 2.2 is already sent and locked as IMHO-REC26-001 (its link has no saved email, since the seed sent none). ${testProjectName("Tier_3", "D3.9")} works the same on Tier 3 (GHS 27,600.00). The PM and CR read D3.9 without editing; the client reads it, and opens the receipt, only once it is sent (log in as ${client.email} on ${RECEIPT_SENT_PROJECT}); the HE, OM and everyone else do not see it.`,
  },
  {
    screen: "D3.8 reconciled payment log, as the FO (RDP-202)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.8`,
    expect: `On ${testProjectName("Tier_1", "D3.8")}, where D3.7 for 2.2 logged the full GHS 43,424.00 and proceeded, D3.8 is open for the FO under Payments, with D3.8 · 2.2 Fabrication Milestone (Design Approval) above the sheet. 1.0: Project Request ID and Project / Client Name are the system's; Reconciling Officer and Date Reconciled say Filled in when the Finance Officer submits; Reference Invoice opens the approved invoice IMHO_INV26_001_ClientTestLtd.pdf. 2.0 shows Expected Invoice Amount GHS 43,424.00, Actual Amount Cleared GHS 43,424.00, Date Cleared in Bank 30 December 2026 and Variance GHS 0.00, none of them editable. 3.0's two tasks read Pending and cannot be changed. Answer 2.0 Yes and 4.0 No and Submit: it is refused until they agree. Submit without signing is refused too. Answer both Yes, Sign on Finance Officer Signature (Date fills in) and Submit: the PM is told in the app and by email. On ${BANK_FEE_PROJECT}, 2.0 shows GHS 43,409.00 cleared and Variance GHS -15.00: answer Yes (bank fees). On ${HALF_PAID_PROJECT}, 2.0 shows GHS 21,712.00 and Variance GHS -21,712.00: answer No to both. ${testProjectName("Tier_3", "D3.8")} works the same on Tier 3 (GHS 27,600.00). The HE and CR read D3.8 without editing; the client and everyone else do not see it.`,
  },
  {
    screen:
      "D3.8 reconciled payment log, as the PM acting as Head of Finance (RDP-202)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D3.8`,
    expect: `After the FO submits D3.8 on ${BANK_FEE_PROJECT} with Yes: the PM reads it, with Reconciling Officer and Date Reconciled filled in, and has Approve and Send back. Approve locks it, both 3.0 tasks read Done, and D3.4, D3.5 and D3.6 for 2.2 show a PAID badge above the sheet; the D3.6 payment reminder to the client is no longer sent. Send back on a Yes returns it to the FO as a draft. After the FO submits it on ${HALF_PAID_PROJECT} with No: there is no Approve button, only Send back. Sending it back locks this D3.8 and reopens D3.7 for 2.2 as a new, empty check for the FO, with the half payment as the first row of Earlier Checks, and the FO is told; the daily reminders start again. Log the other GHS 21,712.00 and Proceed: D3.8 reopens for the FO, now showing GHS 43,424.00 cleared, the two deposits added up. Approving with Yes opens D3.9 for 2.2 for the FO, who is told.`,
  },
  {
    screen: "D3.7 daily bank statement log, as the FO (RDP-201)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.7`,
    expect: `On ${testProjectName("Tier_1", "D3.7")}, where D3.6 sent 2.2's invoice IMHO-INV26-001, D3.7 is open for the FO under Payments, with D3.7 · 2.2 Fabrication Milestone (Design Approval) above the sheet. 1.0: Project Request ID is the system's; Account Checked reads IMHOGEN and the bank name (a placeholder until Finance gives the real account); Checking Officer, Date of Check and Time of Check say Filled in when the check is submitted. 2.0 asks Were any funds deposited by ${client.organisation} in the last 24 hours? Answer No, pick Continue waiting, Sign on Checking Officer Signature (Date fills in) and Submit: the check locks with your name, today and the time filled in, and a new empty check opens at once, with the one just locked as the first row of Earlier Checks (newest first). Answer Yes: Amount Deposited, Transaction Reference / Narration (hint e.g. TRF FROM DANIEL ASANTI - INV002), Value Date and the 3.0 question show, and Submit asks for each. 3.0 shows the Expected Amount, GHS 43,424.00. Type 43409: Variance shows GHS -15.00, and Submit is refused while 3.0 says Yes. Proceed with funds No is refused too. Type 43424, answer Yes, pick Proceed to D3.8 Reconciled Payment Log and Submit: the check locks and no new one opens; D3.8 for 2.2 opens for the FO. From 9:00 each working day after the invoice went, while a check is open, the app reminds the FO in the app and by email (placeholder wording), once a day; Proceed stops it. On ${BANK_WAITING_PROJECT}, two checks with no payment are already under Earlier Checks and the third is open. ${testProjectName("Tier_3", "D3.7")} works the same on Tier 3. The PM and CR read every check without editing; the client and everyone else do not see D3.7.`,
  },
  {
    screen: "D3.6 transmitted invoice record, as the FO (RDP-199)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.6`,
    expect: `On ${testProjectName("Tier_1", "D3.6")}, where D3.4 for 2.2 is locked as IMHO-INV26-001 and the PM approved it at D3.5, D3.6 is open for the FO under Payments, with D3.6 · 2.2 Fabrication Milestone (Design Approval) above the sheet. 1.0: Project Request ID is the system's; Sent To (Client Billing Email) starts on ${client.email} and can be changed; CC / BCC (Project Manager) shows ${loginFor("PM")}; Subject Line reads IMHO GEN Invoice IMHO-INV26-001 - <project name>; File Attached previews the approved invoice as IMHO_INV26_001_ClientTestLtd.pdf; Payment Due Date shows today plus 21 days; Date Sent and Time Sent say Filled in when the invoice is sent. 2.0 starts on the sheet's message with ${client.organisation}, Fabrication Milestone (Design Approval), IMHO-INV26-001, GHS 43,424.00, the due date, 21 days and the bank name (a placeholder until Finance gives the real account), and can be changed. 3.0 reads Payment Clock Started? (Day 1 of 21) and 7-Day Reminder Scheduled?, both filled in on send. There is no Submit: type a Sent To that is not an email and it is refused; press Send invoice with a valid one and the client gets one email with the PDF attached, copied to the PM. Date Sent, Time Sent and Payment Due Date fill in, Link to Sent Email opens the saved email, both 3.0 answers read Yes, and D3.6 locks. Seven days before the due date the app emails the client a reminder (placeholder wording), copied to the PM. On ${INVOICE_SENT_PROJECT}, D3.6 for 2.2 is already sent and locked (its link has no saved email, since the seed sent none). On ${INVOICE_APPROVED_PROJECT}, D3.6 for 2.2 is open too. ${testProjectName("Tier_3", "D3.6")} works the same on Tier 3 (total GHS 27,600.00). The PM and CR read D3.6 without editing; the client reads it, and opens the invoice, only once it is sent; the OM and everyone else do not see it.`,
  },
  {
    screen:
      "D3.5 approved invoice, as the PM acting as Head of Finance (RDP-200)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D3.5`,
    expect: `On ${testProjectName("Tier_1", "D3.5")}, where D3.1 is locked (40% / 40% / 20% of GHS 94,400.00, Net 21 days, 2% monthly interest, 15% VAT) and D3.4 for 2.2 is locked as IMHO-INV26-001, D3.5 is open for the PM under Payments, with D3.5 · 2.2 Fabrication Milestone (Design Approval) above the sheet. 1.0: Project Request ID, Reviewing Officer (Head of Finance) (${staffWith("PM").name}), Date Received for Review (the day D3.4 was submitted) and Project / Client Name are the system's; Reference Draft previews D3.4's invoice. 2.0: mark each check Pass or Fail; a Fail needs the Finance Head's comment, and the note beside 2.1 reads D3.4: GHS 43,424.00 · D3.1: GHS 37,760.00, with the bank and branch filled in and 21 for [N]. 3.0 starts on both tasks Pending. 4.0: Submit is refused without the Head of Finance's signature, with Yes while a check is Fail, with No while every check is Pass, and with a check left unanswered. Answer No with a Fail and a comment, sign and Submit: D3.5 locks at once and sends D3.4 for 2.2 back to the FO with your comment as the reason; log in as the FO, ${loginFor("FO")}, change the invoice and lock it again, and D3.5 reopens with the revision to approve. Answer Yes with every check Pass, sign and Submit: D3.5 locks, both 3.0 tasks read Done, and the approved invoice appears above the sheet as IMHO_INV26_001_ClientTestLtd.pdf, with View to read it and Download to save it. The PDF has the invoice number and the day you approved it, the client and billing address, the line and totals, the bank details, the 21-day payment window and the 2% monthly late penalty. On ${INVOICE_APPROVED_PROJECT}, D3.5 for 2.2 is already approved, so its invoice is there to view. On ${INVOICE_SENT_BACK_PROJECT}, D3.5 for 2.2 is locked with check 2.2 Failed, No and your signature, and D3.4 is back with the FO as a draft. ${testProjectName("Tier_3", "D3.5")} works the same on Tier 3, with T3.D1.15a's GHS 60,000.00 (2.2 at 24000, VAT 3600, total 27600). The FO, HE and CR read D3.5 without editing; the OM and the client do not see it.`,
  },
  {
    screen:
      "D3.1 payment terms extract, as the FO, then the PM to approve (RDP-195)",
    loginAs: "FO",
    path: (id) => `/projects/${id}/tools/D3.1`,
    expect: `On ${testProjectName("Tier_1", "D3.1")}, where D2.12 is locked, D3.1 is open for the FO under Payments. 1.0: Project Request ID, Extracted By (Admin) and Extraction Date say Filled in when D3.1 is submitted, Link to Executed PDF and Reference Contract each have View (the seed's executed contract is a web link, so the first opens nothing real; the second opens D2.12 as a PDF beside the sheet), Project / Client Name names the project and ${client.organisation}, and Total Project Value (GHS) is the contract total, GHS 94,400.00. 2.0 starts on three rows, 2.1 Advance Payment (Contract Signing) at D2.1's 40% with Amount Due GHS 37,760.00, then Fabrication Milestone (Design Approval) and Final Handover (System Delivery) with no percentage; every description can be changed and each Contract Clause Ref shows e.g. Section 3.3.1. Type 40 in row 2.2: its Amount Due reads GHS 37,760.00 at once. Add row gives 2.4 with a bin, and its Amount Due follows its percentage the same way. 3.0 starts on Invoice Payment Window, Late Payment Penalty, Tax / VAT Obligations and Accepted Currency, whose categories cannot be changed, with the sheet's agreed terms (Accepted Currency reads Ghana Cedis (GHS) ONLY), which can; Add row gives 3.5, where the category is typed too. Press Submit while the percentages do not add up to 100, a clause ref is empty, 4.0 is No or nobody signed: it is refused. Make them 100, fill every clause ref, answer Yes, Sign on Finance Officer Signature and Submit: Extracted By and Extraction Date fill in. Log in as the PM, ${loginFor("PM")}: Approve locks D3.1, or Send back returns it to the FO. ${testProjectName("Tier_3", "D3.1")} works the same on Tier 3, with T3.D1.15a's total. The PM, the CA, the CR and the client read D3.1 without editing; the OM and the HE do not see it.`,
  },
  {
    screen: "Testing any one tool",
    loginAs: "PM",
    path: () => "/",
    expect: `Your projects lists a Dev: Test project for every tool after D1.1 on each tier, such as Dev: Test D2.4 Finance Review Draft (Tier 1). Open one and its tool is open and empty, with every tool before it locked with sample answers, so the tool starts from them: D2.4's Reference Draft and PM Review open their PDFs, and D2.6's baselines start from D2.2's figures. Log in as the role that writes the tool to fill it in, and as the others to read it. bun run db:reset puts every project back as seeded.`,
  },
  {
    screen: "Every tool built, locked or open",
    loginAs: "OM",
    path: () => "/",
    expect: `${DEV_LOCKED} (Tier 1) and (Tier 3) have every tool built locked with sample answers, except D2.14, open on both for the CA to record the phase initiation, and D3.3, open on both for the PM to trigger billing the first payment milestone (D3.1 is locked with three milestones): open any tool as any role to see what that role reads. ${DEV_UNLOCKED} (Tier 1) and (Tier 3) have every tool of their tier open at once, empty, without waiting for the one before (development only, never in production): the client's web form is a draft the client can change, and every other tool starts from nothing. A tool that reads an earlier one, such as D1.6 reading D1.5's agreed time, says what it is missing until that one is filled in. D1.4 is sent by the PM: the OM prepares the email, the PM presses Send, and the D1.4 tile shows a Sent chip that turns Delivered once the Inngest dev server runs the delivery check.`,
  },
  {
    screen: "Unpicking a chosen option (RDP-154)",
    loginAs: "OM",
    path: (id) => `/projects/${id}/tools/D1.2`,
    expect: `On ${DEV_UNLOCKED} (Tier 1), D1.2: press Reject as Spam, then press it again: neither decision is chosen. Press Proceed, then Reject: it switches in one press. With neither chosen, Submit for approval says Choose a triage decision to submit, and nothing is sent. Save draft with neither chosen and reload: still neither. Tab to a chosen decision and press Space: it lets go. Pass and Fail in the checks, Yes and No answers and every other one-of-a-few choice let go the same way.`,
  },
  {
    screen: "Sending D1.2 back (RDP-157)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D1.2`,
    expect: `On ${DEV_UNLOCKED} (Tier 1), log in as the OM, ${loginFor("OM")}, fill in D1.2 and press Submit for approval. Then, as the PM, ${loginFor("PM")}, the submitted D1.2 has Send back beside Approve. Send back opens What needs changing?; Send back to the writer stays off until a reason is typed, then says Sent back to the writer. As the OM again, D1.2 is editable with Sent back for changes and the PM's reason at the top. Change it and submit again: the PM sees Approve and Send back once more.`,
  },
  {
    screen: "The PM as Checked by on D1.2 and D1.4 (RDP-159)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D1.2`,
    expect: `On ${DEV_UNLOCKED} (Tier 1), log in as the OM, ${loginFor("OM")}, fill in D1.2 and press Submit for approval: the top bar's Checked by already names the project's PM, and Date checked is still empty. As the PM, ${loginFor("PM")}, press Approve: Checked by still names the PM, with PM beside the name, and Date checked shows when they approved. D1.4 does the same once the PM presses Send, and so does each tool's Export PDF. D1.3 and D1.8 name their approver as before.`,
  },
  {
    screen: "Projects that need a team (IT/Admin)",
    loginAs: "IT/Admin",
    path: () => "/admin/team",
    expect: `${NEEDS_TEAM} is the one running project with nobody on it. Open it to assign people: one of each role is free to take it, since the test projects take up nobody's workload slot. Assign staff in the sidebar has an orange count of 1.`,
  },
  {
    screen: "Every project as IT/Admin",
    loginAs: "IT/Admin",
    path: () => "/",
    expect:
      "Every project, Tier 1 and Tier 3. The IT/Admin holds no project role, so no project shows Your roles.",
  },
  {
    screen: "Project tree in the sidebar",
    loginAs: "PM",
    path: (id) => `/projects/${id}`,
    expect:
      "On a wide screen, the left sidebar lists the 13 workbooks as folders (Onboarding (WB01), Contracting (WB02) and so on). Onboarding is open with its tools as links, each marked with its state. Click a tool to open it. The tree stays on the tool page, with the open tool highlighted. Each tool has a mark: grey dots when not started, orange dots moving clockwise while someone works on it, a solid orange square once locked, and a lock at the right that is open until the tool is locked. A tool that cannot open yet, because the one before it is not locked, is greyed out and is not a link; on the overview its tile says Opens after and the tool it waits on, and typing its address leads back to the overview.",
  },
  {
    screen: "Client sign-up and confirm email",
    loginAs: "Client",
    email: "nobody: sign up with an email you can open",
    path: () => "/sign-up",
    expect:
      "Create your account asks for full name, email and password; the sign-in page links here with Create an account. Create account opens Check your email with the address and Send the link again; signing in before confirming opens it too. The link really is emailed (an address ending in .test or example.com never is). Once confirmed, the client lands on Your projects with only Start new project, and any website request made with that email is already theirs.",
  },
  {
    screen: "Form tools on the same sheet (dev preview)",
    loginAs: "PM",
    path: () => "/dev/form-preview",
    expect:
      "Plain fields sit together in a Details table (Field | Answer). Tables, checklists and read-only blocks each get their own titled box with the same ruled lines. Save draft and Submit for approval sit in the action row at the foot. The same boxes are used by every tool that is a form, such as D1.3 once D1.2 is approved.",
  },
  {
    screen: "Tables with locked and added rows (RDP-144, dev preview)",
    loginAs: "PM",
    path: () => "/dev/form-preview",
    expect:
      "Find the table Locked and added rows. Its two rows, Primary purpose and Main deliverables, show a lock and have no Remove button. Press Add row: a third row opens with an editable name and a Remove button. D1.3 and T3.D1.3a use this table for their own tables once the OM can open them.",
  },
  {
    screen: "Sidebar avatar and sign out, rounded buttons",
    loginAs: "PM",
    path: (id) => `/projects/${id}`,
    expect:
      "At the foot of the sidebar: a rounded avatar with the person's initials, and a rounded sign-out icon at the right. Hover or tab to the avatar: a tooltip says Signed in as and the name. Buttons and badges across the app are rounded; the grid boxes and tables stay square.",
  },
  {
    screen: "Client: start a new project",
    loginAs: "Client",
    email: client.email,
    path: () => "/",
    expect:
      "The client sees their projects, and the last square of the grid is Start new project with a plus. Press it, choose Tier 1 (Custom Engineering & Factory Solutions) or Tier 3 (Engineering Drafting & Digitization), and fill the same form as on the IMHOGEN website. File attachments has Add files: choose images or PDFs and each uploads at once, listed by name with a cross to remove it (needs UPLOADTHING_TOKEN). Send request creates the project with D1.1 locked and opens it; it waits for the IT/Admin to assign a team. D1.1 lists the files by name, and Open file opens each one.",
  },
  {
    screen: "Change requests on the project overview",
    loginAs: "PM",
    path: (id) => `/projects/${id}`,
    expect: `On ${approved}, the PM sees Change requests waiting above the workbooks: the OM asks to change D1.1 Client Email / Web Form because the client sent a photo of the equipment nameplate. Approve or Reject sits beside it. The D1.1 tile below says Change requested.`,
  },
  {
    screen: "The client changed their request (RDP-155)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D1.1`,
    expect: `On ${DEV_LOCKED} (Tier 1): as the OM, ${loginFor("OM")}, ask for a change to D1.1 on the project overview; as the PM, approve it. As the client, ${client.email}, open D1.1, change Title and Timeline, add or take off a file (needs UPLOADTHING_TOKEN to add), and press Send the changes. The PM and the OM each get a bell note, The client changed their request on ${DEV_LOCKED} (Tier 1); clicking it opens D1.1. There Title and Timeline are tinted, each with Was: and the old answer under it; the rest read as before; Changed files lists each file as Added or Removed. The tint stays until the next change request on D1.1 is approved.`,
  },
  {
    screen: "Withdraw a submitted tool, as the OM (RDP-152)",
    loginAs: "OM",
    path: (id) => `/projects/${id}/tools/D1.3`,
    expect: `On ${DEV_UNLOCKED} (Tier 1), fill in D1.3 and press Submit for approval. Withdraw appears at the foot of the sheet. Press it: it asks Take this back to fix it? Press Yes, withdraw: D1.3 is a draft again with Save draft and Submit for approval, and the Iteration stays the same. The PM, ${loginFor("PM")}, sees no Withdraw on a D1.3 the OM submitted, and after a withdraw their waiting for approval note is read. D1.2 offers the same Withdraw once submitted.`,
  },
  {
    screen: "Request a change from a locked tool, as the OM (RDP-152)",
    loginAs: "OM",
    path: (id) => `/projects/${id}/tools/D1.3`,
    expect: `On ${DEV_LOCKED} (Tier 1), D1.3 is locked and shows Request a change at the foot of the sheet, and no Withdraw. Press it, give a reason and Send request: the button goes and Change requested shows next to the Locked badge. The PM decides it on the project page.`,
  },
  {
    screen: "Iteration after a change request (RDP-156)",
    loginAs: "OM",
    path: (id) => `/projects/${id}/tools/D1.3`,
    expect: `On ${DEV_LOCKED} (Tier 1), D1.3's top bar shows Iteration 1. Press Request a change and send it. The PM, ${loginFor("PM")}, approves it on the project page. Back on D1.3 the OM edits and submits, and the PM approves: the top bar now shows Iteration 2. A send back and resubmit still raises it by 1 as before; a withdraw does not.`,
  },
  {
    screen: "Comments on a tool (RDP-158)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D1.2`,
    expect: `On ${DEV_LOCKED} (Tier 1), D1.2 ends with a Comments box: the PM's question with the OM's reply indented under it, each with the name, role in full and time, and Reply and Resolve; under it a folded "Resolved by" thread that opens when pressed; then Add a comment. Write a comment and press Comment: the OM, ${loginFor("OM")}, gets a New comment on D1.2 notification that opens D1.2 at the comment. Their reply gives the PM a New reply notification. Every tool, locked or not, has the box; the client never sees it.`,
  },
  {
    screen: "Every tool saves by itself (RDP-153)",
    loginAs: "OM",
    path: (id) => `/projects/${id}/tools/D1.2`,
    expect: `On ${DEV_UNLOCKED} (Tier 1), D1.2 has no Save draft, only Submit for approval. Type a reviewer note: a moment later the foot says Saving… then ✓ Saved. Click Project overview and come back: the note is there. Type and click away at once: it saves on the way and goes. With the network off (browser dev tools, Offline), typing shows Not saved. Retrying…, and clicking a link asks Your latest changes are not saved yet. Leave anyway? with Leave and Stay; back online it saves by itself. Every other tool, D1.5 and D1.6 among them, saves the same way.`,
  },
  {
    screen: "Export a tool as a PDF (RDP-162)",
    loginAs: "PM",
    path: (id) => `/projects/${id}/tools/D1.14`,
    expect: `On ${DEV_LOCKED} (Tier 1), D1.14's top bar has Export PDF at the right. Press it: a file named D1.14 Cost Estimation Sheet - Dev- Every Tool Locked (Tier 1).pdf downloads (a colon or slash in a name becomes -). It starts with the tool's ID and name, the project and Locked, then the document control (request ID, prepared by, checked by, dates, iteration). Each section follows with the sheet's own title and order: fields as label and answer, tables as tables whose long text wraps, the totals the sheet works out, signatures as who signed and when, files by name, and — for an empty answer. Every page is A4 with Page 1 of N at the foot. Every tool with a record has the button, a draft too (try any tool on ${DEV_UNLOCKED} (Tier 1) once something is typed). A tool with no record has none, and the client gets none on a tool IMHOGEN shares only once it is approved.`,
  },
  {
    screen: "PDF preview field (RDP-163, dev preview)",
    loginAs: "PM",
    path: () => "/dev/form-preview",
    expect: `Near the foot, the Appendices box has three rows. Appendix A: D1.15 Project Brief & Draft Budget has View: press it and a panel slides in from the right (half the screen on a wide one, all of it on a phone) with ${DEV_LOCKED} (Tier 1)'s D1.15 as a PDF that scrolls through every page, then Download (saves the file) and Open (a new tab). Appendix B has View greyed and says Not started; Appendix C has View greyed and says No access. Log in as the HE, ${loginFor("HE")}, who may not read D1.15: Appendix A says No access too, and its address, /api/projects/<project id>/tools/D1.15/pdf, answers not found. D2.1's appendices use the same field once that tool is built.`,
  },
  {
    screen: "PDF preview field on a Tier 3 project (RDP-181, dev preview)",
    loginAs: "PM",
    path: () => "/dev/form-preview?tier=3",
    expect: `The preview reads ${DEV_LOCKED} (Tier 3). Appendix A still names D1.15 in its label, but View opens a panel headed T3.D1.15a T3 Drafting SOW & Quote, the tool Tier 3 uses in its place, with T3.D1.15a's record as a PDF; Download saves a file named after T3.D1.15a. Its address, /api/projects/<project id>/tools/T3.D1.15a/pdf, gives the PDF, and so does the D1.15 address on this project; on ${DEV_LOCKED} (Tier 1) the T3.D1.15a address answers not found. Without ?tier=3 the page shows D1.15 exactly as before. Log in as the HE, ${loginFor("HE")}, who may not read T3.D1.15a: Appendix A says No access.`,
  },
  {
    screen:
      "Tables and fields: wide tables scroll, no padlocks, one field look (RDP-269)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P1.2`,
    expect: `On ${testProjectName("Tier_1", "P1.2")}, LIFE PHASE ANALYSIS TABLE's headers each sit on one line ("Conditions (Operating/External)" included) and its life phases, "Manufacturing/Fabrication" too, fit their column. The table is wider than the sheet, so it scrolls left and right inside its own box, with a thin scrollbar and a fade on the edge with more columns; the page itself never scrolls sideways. The life phases have no padlock: their text is a step quieter, with a not-allowed cursor on hover. Press an Activity Description box: a pop-up titled Activity Description, with Material Sourcing (the row) under it, has a large text box. Type a long answer and press Done: the cell shows its first line cut off with "…" and the row stays one line tall; Cancel drops what was typed. Text boxes, pick lists and dates share one fill. On ${testProjectName("Tier_1", "P1.3")}, LP-001 to LP-011 sit on one line and every choice shows in full. On ${testProjectName("Tier_1", "P2.2")}, Variance shows "-" with no box, even when clicked. On Dev: P3b.1 Submitted (Tier 1), each function name reads once with its first word in bold ("Position Meat") and Linked SID shows the IDs only, the full name on hover. As the AE, ${loginFor("AE")}, on Dev: P4.2a Submitted (Tier 1) the concept grid has no darker FID or Function column and its picks read as text, and on Dev: P4.3 Submitted (Tier 1) the matrix has no darker criteria column and the DECISION SUMMARY's headers sit on one line. On a phone (375px) rows stack as before. Check light and dark.`,
  },
  {
    screen:
      "Side tree: short names, greyed-out tools, closing the sidebar (RDP-270)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3a.2`,
    expect: `On ${testProjectName("Tier_1", "P3a.2")}, on a wide screen, the sidebar's project card shows T1 and the project's name on one line, with no request ID. The workbooks read Onboarding, Contracting, Payments, Team planning, Engineering design and so on, with no (WB0…). Engineering design's folders read Establish the transformation process and the like, with no P-code, at the same size as the workbooks, on one line cut off with "…". The padlocks at the end of the tool rows are small. Open Payments: every WB03 tool is listed greyed out, with a not-allowed cursor and "You don't have access to this tool" on hover, and none opens; the same goes for any tool the LE may not open in other workbooks. Press the sidebar icon at the top right of the sidebar: the sidebar closes and the page takes its room, with a small button left in the margin; reload and it stays closed; press that button and the sidebar is back. A client, ${client.email}, sees no greyed-out tools. Check light and dark.`,
  },
  {
    screen:
      "Tool pages: plain fields, sentence-case titles, reference lists, no-access page and 404 (RDP-271)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3a.1`,
    expect: `On ${testProjectName("Tier_1", "P3a.1")}, no "Types of operands" box: the Type pick lists read Material (M), Energy (E), Information (I) and Living Thing (L). Box titles are in sentence case with no P-code ("Establish the transformation process"). Review comments is a box of its own reading "No review comments yet" in grey, and Reference documents is a plain list of names, each opening its PDF. On P1.1 every box of single fields shows each label over its answer, and on a wide screen the page never scrolls sideways, only a wide table inside its box. On P3a.2 the Operator(s) choices read Human System (HuS) and so on, with no Operators box. As the AE, ae@imhogen.test, on ${testProjectName("Tier_1", "P4.2b")} at /tools/P4.2b, each empty sketch cell is a small empty frame with Open canvas under it and no words. As the LE, go to /tools/D3.1 on any project: the page says "You don't have access to this tool" with the side tree and Back to the project. Go to /projects/00000000-0000-4000-8000-000000000000: the app's own "Page not found" with Your projects. On a phone (375px) the title card sits just under the top bar. Check light and dark.`,
  },
  {
    screen:
      "Drawing canvas: previews, a pop-up that expands, and the operations flow (RDP-272)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P3a.3`,
    expect: `On Dev: P3a.3 Submitted (Tier 1), the Technical process diagram shows as a preview 12rem tall, the whole drawing fitted on its white ground in either theme; click it and it opens large with Close. On Dev: P4.1a Submitted (Tier 1), every option card's picture is a preview of the same smaller size, and a card with no picture shows a filled frame of that size. As the LE, le@imhogen.test, on ${testProjectName("Tier_1", "P3a.3")} at /tools/P3a.3, press Open canvas: the canvas opens in a large pop-up with Expand, Cancel and Save and close at the top; Expand turns it to full screen and Shrink turns it back; on a phone (375px) it is always full screen with no Expand. Draw something and press Save and close: the page shows its preview with Edit under it. On ${testProjectName("Tier_1", "P3a.2")} at /tools/P3a.2, the Operations flow boxes are all one size, Start and End are badges, an empty stage is a dashed outline with its SID, and a line that wraps starts with an arrow in. Check light and dark.`,
  },
  {
    screen:
      "P3a.1: operand tables side by side and a connected transformation diagram (RDP-273)",
    loginAs: "LE",
    path: (id) => `/projects/${id}/tools/P3a.1`,
    expect: `On ${testProjectName("Tier_1", "P3a.1")}, Input operands and Output operands sit side by side on a wide screen, each Operand then a narrow Type, and each starts with one row. Type's list reads Material (M), Energy (E), Information (I) and Living Thing (L); once picked the cell shows the letter, with the name on hover. Empty, the Transformation process diagram shows dashed outlines with muted headings and no "-". Type in it and watch it fill: five equal operator boxes joined by lines to a bar that drops into the process box; Inputs, the process (only as wide as its text) and Outputs on one line, joined by arrows; operands as tags such as "Fresh Meat · M". On a phone (375px) it stacks with arrows down. As the HE, he@imhogen.test, on Dev: P3a.1 Submitted (Tier 1), Export PDF draws the same diagram. Check light and dark.`,
  },
  {
    screen:
      "Workbook 5 sample data: each tool's own pictures and answers (RDP-274)",
    loginAs: "HE",
    path: (id) => `/projects/${id}/tools/P3b.3`,
    expect: `After bun run db:reset, open each Workbook 5 tool's Dev: … Submitted (Tier 1) project, from P3a.3 to P6.2, and its Export PDF. Every picture loads, and each tool has its own: P3a.3 the technical process, P3b.3 the function structure, P4.1a five slice thickness sketches, P4.1b three ways to hold the meat, P4.2a and P4.2b the options picked, P4.4a the topology, P4.4b the iconic topology, P4.5a the three organs, P4.5b three variants, P5a.3 four layouts, and P5a.4 to P5b.2 one picture per group or part. No table repeats one answer down its rows: P1.2 to P1.6 (seen locked on a later project, such as Dev: P3a.1 Submitted) each have their own row, and P3a.2's Effects on operands differ by stage. P4.5a lists "None" under Functions not in any organ.`,
  },
  {
    screen: "Notification bell (RDP-115)",
    loginAs: "PM",
    path: () => "/",
    expect: `A bell at the top right of the sidebar header (on a narrow screen, in the top bar) with a number on it: one unread note for each project where ${CURRENT_TOOL} waits for the ${approver}'s approval, and one for the change waiting on ${approved}, then older read notes. Click one: you go to its page and the number drops by 1. Mark all read clears them. The OM, ${loginFor("OM")}, has no notifications.`,
  },
]
