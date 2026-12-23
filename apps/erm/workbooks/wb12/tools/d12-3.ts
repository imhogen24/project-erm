import {
  ESCALATED,
  PENDING,
  RESOLVED,
  SUPPORT_TRACKER,
  YES,
  ticketStatuses,
  yesNo,
} from "@/lib/support-tracker"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Support window metadata"

const escalation = "3.0 Escalation check"

const review = "4.0 Tracker review"

// D12.3, Post-Delivery Support Tracker (Workbook 12, both tiers): open once
// the first D12.2 locks, one per project, kept open through the 30-day
// support window from handover. The Project Manager logs each problem the
// client reports as a ticket, numbered TCK-01 on, and the client is told of
// each one pending, resolved or escalated; the LE of each escalated. In the
// window's last 7 days 4.0 turns to Yes, and the PM and the QA Officer are
// told once that the final audit is due (server/support/support-tracker.ts).
// With every ticket resolved, submitting then locks it.
export const supportTracker = defineTool({
  id: SUPPORT_TRACKER,
  name: "Post-Delivery Support Tracker",
  workbook: "wb12",
  tier: "both",
  locksOnSubmit: true,
  submitWhen: [
    {
      field: "tickets",
      column: "status",
      is: RESOLVED,
      namesRows: true,
      // A window the client reported nothing in closes too.
      orNoRows: true,
      message: "Resolve every ticket before closing the tracker",
    },
    {
      field: "finalWeek",
      is: YES,
      message: "The tracker closes in the last 7 days of the support window",
    },
  ],
  announcesRowOnSave: [
    {
      table: "tickets",
      when: { column: "status", is: PENDING },
      needs: ["dateReported", "description"],
      notifies: ["Client"],
      title: "Support ticket pending",
      message: "Pending: [description]",
    },
    {
      table: "tickets",
      when: { column: "status", is: RESOLVED },
      needs: ["description", "resolution"],
      notifies: ["Client"],
      title: "Support ticket resolved",
      message: "Resolved: [description]. What was done: [resolution]",
    },
    {
      table: "tickets",
      when: { column: "status", is: ESCALATED },
      needs: ["description"],
      notifies: ["Client", "LE"],
      title: "Support ticket escalated",
      message: "Escalated: [description]",
    },
  ],
  fields: [
    {
      key: "windowStart",
      label: "Support Window Start Date (Handover)",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "windowEnd",
      label: "Window End Date",
      type: "date",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "clientContact",
      label: "Client Contact",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "supportLead",
      label: "IMHOGEN Support Lead",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["PM", "LFE"] },
      section: metadata,
    },
    {
      key: "tickets",
      label: "2.0 Issue resolution log",
      type: "table",
      columns: [
        {
          key: "ticket",
          label: "Ticket #",
          type: "text",
          numbered: { prefix: "TCK-", digits: 2 },
        },
        {
          key: "dateReported",
          label: "Date Reported",
          type: "date",
          required: true,
        },
        {
          key: "description",
          label: "Client Issue Description",
          type: "text",
          required: true,
        },
        {
          key: "diagnosis",
          label: "IMHOGEN Diagnosis / Root Cause",
          type: "text",
          requiredWhen: {
            column: "status",
            is: RESOLVED,
            message: "Give the root cause",
          },
        },
        {
          key: "resolution",
          label: "Resolution Action Taken",
          type: "text",
          requiredWhen: {
            column: "status",
            is: RESOLVED,
            message: "Say what was done",
          },
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: ticketStatuses,
          startsAs: PENDING,
          tones: { [RESOLVED]: "good", [ESCALATED]: "bad" },
        },
        {
          key: "dateClosed",
          label: "Date Closed",
          type: "date",
          notBefore: "dateReported",
          requiredWhen: {
            column: "status",
            is: RESOLVED,
            message: "Give the day it was closed",
          },
        },
      ],
    },
    {
      key: "escalationCheck",
      label:
        "Did any tickets require a physical field-service visit or replacement of a D7 procured part?",
      type: "text",
      required: true,
      placeholder: "No, or Yes: replaced drive belt from D7 stock",
      section: escalation,
    },
    {
      key: "finalWeek",
      label:
        "Is the support window approaching its final 7 days, triggering the D12.4 Final Operational Audit?",
      type: "select",
      options: yesNo,
      systemFilled: true,
      section: review,
    },
  ],
})
