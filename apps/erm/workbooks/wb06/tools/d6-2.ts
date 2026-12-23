import { PRESENTATION_INVITE, YES, yesNo } from "@/lib/presentation-invite"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Meeting metadata"

const script = "2.0 Standard invite script"

const verification = "3.0 Scheduling verification"

// D6.2, Presentation Meeting Invite & Agenda, Workbook 6 Tier 1, in the
// Client feedback folder, once per review round after that round's D6.1
// locks. The PM sets the meeting and presses Send invite, which emails the
// client the script with a calendar file and can be pressed again after a
// change, as an update to the same meeting
// (server/review/presentation-invite.ts). Once it has gone and both 3.0
// answers are Yes, the PM submits, which locks D6.2 and opens D6.3. Nobody
// approves it.
export const d62 = defineTool({
  id: PRESENTATION_INVITE,
  name: "Presentation Meeting Invite & Agenda",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  // The script as it went out stays; 1.0 can change and go as an update.
  freezesOnceSet: { field: "inviteSentAt", fields: ["script"] },
  submitNeeds: [
    { field: "inviteSentAt", message: "Send the invite to the client first" },
  ],
  submitWhen: [
    {
      field: "inviteAccepted",
      is: YES,
      message: "Answer Yes once the client has accepted the invite",
    },
    {
      field: "deckReady",
      is: YES,
      message: "Answer Yes once the presentation deck is ready",
    },
  ],
  fields: [
    {
      key: "proposedDate",
      label: "Proposed Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "meetingTime",
      label: "Time",
      type: "time",
      required: true,
      section: metadata,
    },
    {
      key: "platform",
      label: "Platform / Location",
      type: "text",
      required: true,
      placeholder: "e.g. HQ / Google Meet",
      section: metadata,
    },
    {
      key: "leadPresenter",
      label: "Lead Presenter",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "project" },
      section: metadata,
    },
    {
      key: "clientAttendees",
      label: "Required Client Attendees",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "script",
      label: "Standard Invite Script",
      type: "longText",
      required: true,
      section: script,
    },
    {
      key: "inviteSent",
      label: "Invite sent",
      type: "text",
      systemFilled: true,
      systemNote: "Filled in when the invite is sent",
      section: verification,
    },
    {
      key: "inviteAccepted",
      label: "Calendar Invite sent and accepted?",
      type: "select",
      options: yesNo,
      required: true,
      section: verification,
    },
    {
      key: "deckReady",
      label: "Presentation Deck (D5 output) Ready?",
      type: "select",
      options: yesNo,
      required: true,
      section: verification,
    },
    // What the system keeps to send the invite: when it went, which version,
    // what it said, and the date and time filled into the script.
    {
      key: "inviteSentAt",
      label: "Invite sent at",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "inviteSequence",
      label: "Invites sent",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "inviteDigest",
      label: "Invite sent for",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "inviteWhen",
      label: "Date and time sent",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
  ],
})
