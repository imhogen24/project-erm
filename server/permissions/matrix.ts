import { roles, type Role } from "@/db/schema"
import { tools } from "@/server/tools/registry"

export type Access = "RW" | "RO" | "RA"

export type Action = "read" | "write" | "approve"

// For each tool, the access each role has. A role that is missing has none.
export const permissionMatrix = {
  // D1.1 is the client's own web form: only the client writes it, and it locks
  // as soon as it is submitted, so it has no approver. The OM prepares D1.2 to
  // D1.7 and the PM approves them, since reviewing is not approving.
  "D1.1": { Client: "RW", OM: "RO", PM: "RO", CR: "RO", "IT/Admin": "RO" },
  "D1.2": { OM: "RW", PM: "RO", CA: "RO", CR: "RO", "IT/Admin": "RO" },
  "D1.3": { OM: "RW", PM: "RA", CA: "RO", CR: "RO", "IT/Admin": "RO" },
  "D1.4": {
    Client: "RO",
    OM: "RW",
    PM: "RO",
    CA: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "D1.5": {
    Client: "RO",
    OM: "RW",
    PM: "RO",
    LE: "RO",
    CA: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "D1.6": {
    Client: "RO",
    OM: "RW",
    PM: "RO",
    LE: "RO",
    CA: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "D1.7": { Client: "RO", OM: "RW", PM: "RA", LE: "RO", "IT/Admin": "RO" },
  "D1.8": { Client: "RO", OM: "RO", PM: "RA", LE: "RW", "IT/Admin": "RO" },
  "D1.9": { OM: "RW", PM: "RO", LE: "RO", HE: "RA", "IT/Admin": "RO" },
  "D1.10": { OM: "RO", PM: "RA", LE: "RW", HE: "RO", "IT/Admin": "RO" },
  "D1.11": { OM: "RO", PM: "RA", LE: "RW", HE: "RO", "IT/Admin": "RO" },
  "D1.12": {
    Client: "RO",
    OM: "RO",
    PM: "RA",
    LE: "RW",
    HE: "RO",
    QA: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "D1.13": {
    Client: "RO",
    OM: "RO",
    PM: "RA",
    LE: "RW",
    FO: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "D1.14": {
    OM: "RO",
    PM: "RA",
    LE: "RW",
    FO: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "D1.15": {
    Client: "RO",
    OM: "RO",
    PM: "RA",
    LE: "RW",
    FO: "RO",
    CA: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "D1.16": {
    OM: "RO",
    PM: "RA",
    LE: "RW",
    CA: "RO",
    HE: "RO",
    "IT/Admin": "RO",
  },
  "D2.1": { PM: "RO", CA: "RW", HE: "RO", "IT/Admin": "RO" },
  // The FO reads the draft and the PM's review, which D2.4 shows them. The HE
  // reads the draft and both reviews, which D2.5 checks are in.
  "D2.2": { PM: "RO", FO: "RO", CA: "RW", HE: "RO", CR: "RO" },
  "D2.3": { PM: "RA", FO: "RO", CA: "RO", HE: "RO", CR: "RO" },
  "D2.4": { PM: "RO", FO: "RA", CA: "RO", HE: "RO", CR: "RO" },
  "D2.5": { PM: "RO", FO: "RO", CA: "RO", HE: "RA", CR: "RO" },
  "D2.6": { PM: "RO", FO: "RO", CA: "RW", HE: "RO", CR: "RO" },
  "D2.7": { Client: "RO", PM: "RO", CA: "RW", CR: "RO" },
  "D2.8": { Client: "RO", PM: "RO", CA: "RW", LO: "RO", CR: "RO" },
  "D2.9": { Client: "RO", PM: "RO", CA: "RW", HE: "RO", CR: "RO" },
  "D2.10": { Client: "RO", PM: "RO", FO: "RO", CA: "RW", HE: "RO", CR: "RO" },
  "D2.11": { Client: "RW", PM: "RO", CA: "RW", HE: "RW", CR: "RO" },
  "D2.12": { Client: "RO", PM: "RA", FO: "RO", CA: "RW", HE: "RO", CR: "RO" },
  "D2.13": { PM: "RO", CA: "RW", CR: "RO" },
  "D2.14": { PM: "RA", FO: "RO", CA: "RW", CR: "RO" },
  D2: { PM: "RO", FO: "RO", CA: "RW", CR: "RO" },
  "D3.1": { Client: "RO", PM: "RA", FO: "RW", CA: "RO", CR: "RO" },
  "D3.2": { PM: "RO", FO: "RW", CR: "RO" },
  "D3.3": { PM: "RW", FO: "RA", HE: "RO", CR: "RO" },
  "D3.4": { PM: "RO", FO: "RW", CR: "RO" },
  "D3.5": { PM: "RA", FO: "RW", HE: "RO", CR: "RO" },
  "D3.6": { Client: "RO", PM: "RO", FO: "RW", CR: "RO" },
  "D3.7": { PM: "RO", FO: "RW", CR: "RO" },
  "D3.8": { PM: "RA", FO: "RW", HE: "RO", CR: "RO" },
  "D3.9": { Client: "RO", PM: "RO", FO: "RW", CR: "RO" },
  "D3.10": { PM: "RA", FO: "RW", HE: "RO", CR: "RO" },
  "D3.11": { Client: "RO", PM: "RO", FO: "RW", HE: "RO", LO: "RO", CR: "RO" },
  D4: { OM: "RO", PM: "RA", HE: "RW", CR: "RO" },
  "D4.1": { OM: "RO", PM: "RA", LE: "RW", AE: "RO", HE: "RO", CR: "RO" },
  "D4.2": { OM: "RO", PM: "RA", LE: "RW", AE: "RO", HE: "RO", CR: "RO" },
  "D4.3": { PM: "RA", LE: "RW", AE: "RO", LD: "RO", HE: "RO", CR: "RO" },
  "D4.4": { PM: "RA", LE: "RO", AE: "RO", LD: "RO", HE: "RW", CR: "RO" },
  "D4.5": { PM: "RA", LE: "RW", AE: "RO", LD: "RO", HE: "RO", CR: "RO" },
  "D4.6": {
    Client: "RO",
    PM: "RW",
    LE: "RO",
    AE: "RO",
    LD: "RO",
    LO: "RO",
    CR: "RO",
  },
  "D4.7": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    LD: "RO",
    LO: "RO",
    CR: "RO",
  },
  "D4.8": { PM: "RA", LE: "RO", HE: "RW", CR: "RO" },
  "P1.1": {
    Client: "RO",
    PM: "RA",
    LE: "RW",
    AE: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P1.2": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P1.3": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P1.4": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P1.5": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P1.6": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P2.1": { PM: "RO", LE: "RW", HE: "RA", CR: "RO" },
  "P2.2": {
    PM: "RO",
    LE: "RW",
    HE: "RA",
    CR: "RO",
  },
  "P3a.1": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    HE: "RA",
    CR: "RO",
  },
  "P3a.2": { LE: "RW", AE: "RO", HE: "RA", CR: "RO" },
  "P3a.3": { LE: "RW", AE: "RO", HE: "RA", CR: "RO" },
  "P3b.1": { LE: "RW", AE: "RO", HE: "RA", CR: "RO" },
  "P3b.2": { LE: "RW", AE: "RO", HE: "RA", CR: "RO" },
  "P3b.3": { LE: "RW", AE: "RO", LD: "RO", HE: "RA", CR: "RO" },
  "P4.1a": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.1b": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.2a": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.2b": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.3": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.4a": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.4b": { LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  "P4.5a": { LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  "P4.5b": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    LD: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P5a.1": { PM: "RO", LE: "RW", AE: "RO", HE: "RA", QA: "RO", CR: "RO" },
  "P5a.2": { PM: "RO", LE: "RW", AE: "RO", HE: "RA", QA: "RO", CR: "RO" },
  "P5a.3": { LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  "P5a.4": { LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  "P5a.5": { LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  "P5b.1": { PM: "RO", LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  "P5b.2": { PM: "RO", LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  "P6.1": {
    PM: "RO",
    LE: "RO",
    AE: "RW",
    LD: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P6.2": {
    PM: "RO",
    LE: "RO",
    AE: "RW",
    LD: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  // The PM fills D6.5.1 in and its submit locks it: nobody approves it.
  "D6.5.1": { PM: "RW", LE: "RO", AE: "RO", LD: "RO", CR: "RO" },
  // D6.5.2a feeds D6.5.2 and takes its row. The LE's submit locks it.
  "D6.5.2a": { PM: "RO", LE: "RW", AE: "RO", LD: "RO", HE: "RO", CR: "RO" },
  // The LE fills D6.5.2 in and its submit locks it: nobody approves it.
  "D6.5.2": { PM: "RO", LE: "RW", AE: "RO", LD: "RO", HE: "RO", CR: "RO" },
  // The AE keeps D6.5.3 up to date and its submit locks it.
  "D6.5.3": { PM: "RO", LE: "RO", AE: "RW", LD: "RO", CR: "RO" },
  // The LD fills D6.5.4 in; only the HE approves it (its `approvers`),
  // though the LE holds RA too.
  "D6.5.4": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RW",
    HE: "RA",
    CR: "RO",
  },
  // The PM sends D6.1 to the client, which locks it: nobody approves it.
  "D6.1": { Client: "RO", PM: "RW", LE: "RO", CR: "RO" },
  // The PM sends D6.2's invite and submits it, which locks it.
  "D6.2": {
    Client: "RO",
    PM: "RW",
    LE: "RO",
    AE: "RO",
    LD: "RO",
    LO: "RO",
    CR: "RO",
  },
  // The PM signs and submits D6.3, which locks it; nobody approves it.
  "D6.3": {
    Client: "RO",
    PM: "RW",
    LE: "RO",
    AE: "RO",
    LD: "RO",
    LO: "RO",
    CR: "RO",
  },
  // The client fills in, signs and submits D6.4, which locks it.
  "D6.4": { Client: "RW", PM: "RO", LE: "RO", LO: "RO", CR: "RO" },
  // The PM signs and submits D6.5, which locks it; the client never sees it.
  "D6.5": { PM: "RW", LE: "RO", AE: "RO", LD: "RO", CR: "RO" },
  "D6.6": { PM: "RW", LE: "RA", AE: "RO", LD: "RO", CR: "RO" },
  "D6.7": { PM: "RW", LE: "RO", AE: "RO", LD: "RW", CR: "RO" },
  // The AE signs and submits D6.8, which locks it; the LD checks the
  // package in D6.9. The client reads it without the internal-only row.
  "D6.8": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RW",
    LD: "RO",
    HE: "RA",
    CR: "RO",
  },
  // The LD checks D6.9 and submits it; a Fail sends D6.8 back to the AE.
  // The HE signs an all-Pass check, which approves it; the LE reads it.
  "D6.9": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RW",
    HE: "RA",
    CR: "RO",
  },
  // The HE prepares D6.10 and sends it; the client accepts and signs, or
  // asks for further revisions; the HE countersigns. The PM and CR read it,
  // and so do the AE and LE, who write and check D7.1 from the locked design
  // it accepts (its Reference CAD Lock).
  "D6.10": { Client: "RW", PM: "RO", LE: "RO", AE: "RO", HE: "RW", CR: "RO" },
  "D6.11": { PM: "RA", LE: "RO", AE: "RO", LD: "RO", CR: "RO" },
  // Workbook 7, Procurement. The FO reads D7.1 too, as D7.2's Reference BOM
  // when clearing the buying plan.
  "D7.1": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RW",
    LD: "RO",
    FO: "RO",
    HE: "RO",
    PO: "RO",
    CR: "RO",
  },
  "D7.2": { PM: "RO", LE: "RO", AE: "RO", FO: "RA", PO: "RW", CR: "RO" },
  "D7.3": { PM: "RO", LE: "RO", FO: "RO", PO: "RW", CR: "RO" },
  "D7.4": { PM: "RO", LE: "RO", FO: "RO", HE: "RA", PO: "RW", CR: "RO" },
  "D7.5": { PM: "RO", FO: "RA", HE: "RO", PO: "RW", CR: "RO" },
  "D7.6": { PM: "RO", LE: "RO", PO: "RO", IO: "RW", QA: "RA", CR: "RO" },
  "D7.7": {
    PM: "RO",
    LE: "RO",
    PO: "RO",
    IO: "RW",
    QA: "RO",
    LO: "RA",
    CR: "RO",
  },
  "D8.2": { PM: "RO", LE: "RO", IO: "RO", WS: "RW", CR: "RO" },
  // The T's RA is their own row's signature, not an approval: nobody
  // approves D8.3 (`locksWhenRowsSigned`).
  "D8.3": { PM: "RO", LE: "RO", IO: "RO", WS: "RW", T: "RA", CR: "RO" },
  "D8.1": {
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RO",
    HE: "RO",
    PO: "RO",
    IO: "RO",
    WS: "RW",
    CR: "RO",
  },
  "D8.4": {
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RO",
    HE: "RO",
    PO: "RO",
    IO: "RO",
    WS: "RW",
    CR: "RO",
  },
  // D8, the Master Fabrication Database: the company-wide fabrication page
  // (/fabrication), read by company role, its machines kept by the WS.
  D8: { PM: "RO", PO: "RO", WS: "RW", CR: "RO" },
  D9: { PM: "RO", QA: "RW", CR: "RO" },
  // The archive page: CR keeps it, the PM reads it; nothing is typed there.
  D10: { PM: "RO", CR: "RW" },
  // The delivery page: the LO keeps it, the PM and IT/Admin read it;
  // nothing is typed there.
  D11: { PM: "RO", LO: "RW", "IT/Admin": "RO" },
  "D8.5": { PM: "RO", LE: "RO", IO: "RO", WS: "RW", QA: "RA", CR: "RO" },
  "D8.6": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RO",
    HE: "RO",
    PO: "RO",
    IO: "RO",
    WS: "RW",
    QA: "RA",
    CR: "RO",
  },
  "D9.1": {
    PM: "RO",
    LE: "RO",
    IO: "RO",
    WS: "RO",
    T: "RO",
    QA: "RW",
    CR: "RO",
  },
  "D9.2": {
    PM: "RO",
    LE: "RO",
    IO: "RO",
    WS: "RO",
    T: "RO",
    QA: "RW",
    CR: "RO",
  },
  "D9.3": {
    PM: "RO",
    LE: "RA",
    IO: "RO",
    WS: "RO",
    T: "RO",
    QA: "RW",
    CR: "RO",
  },
  "D9.4": {
    PM: "RO",
    LE: "RA",
    IO: "RO",
    WS: "RO",
    T: "RO",
    QA: "RW",
    CR: "RO",
  },
  "D9.5": {
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RO",
    IO: "RO",
    WS: "RO",
    T: "RO",
    QA: "RW",
    CR: "RO",
  },
  "D9.6": {
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RO",
    IO: "RO",
    WS: "RW",
    T: "RO",
    QA: "RW",
    CR: "RO",
  },
  "D9.7": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    HE: "RA",
    IO: "RO",
    WS: "RO",
    T: "RO",
    QA: "RW",
    CR: "RO",
  },
  "D9.8": {
    Client: "RO",
    PM: "RA",
    LE: "RO",
    HE: "RO",
    IO: "RO",
    WS: "RO",
    T: "RO",
    QA: "RW",
    CR: "RO",
  },
  "D10.1": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RW",
    LD: "RO",
    HE: "RO",
    QA: "RO",
    CR: "RW",
  },
  // HE raised from PERMISSIONS.md's RO to RA: the sheet asks for the Head
  // of Engineering's signature, which approves and locks it.
  "D10.2": {
    PM: "RO",
    LE: "RW",
    AE: "RO",
    LD: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RW",
  },
  "D10.3": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RW",
    LD: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RW",
  },
  "D10.4": {
    PM: "RO",
    LE: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RW",
  },
  // The HE signs the sheet's Head of R&D Signature, so approves it, as on
  // D10.2.
  "D10.5": {
    PM: "RW",
    LE: "RO",
    AE: "RO",
    LD: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RW",
  },
  // The LO and the PM each sign, the PM's signature (the sheet's Head of
  // Operations) approving it.
  "D10.6": {
    Client: "RO",
    PM: "RA",
    LE: "RO",
    HE: "RO",
    QA: "RO",
    LO: "RA",
    CR: "RW",
  },
  "D11.1": {
    Client: "RO",
    PM: "RO",
    PO: "RO",
    IO: "RW",
    LO: "RW",
    "IT/Admin": "RO",
  },
  "D11.2": {
    Client: "RO",
    PM: "RO",
    IO: "RW",
    QA: "RA",
    LO: "RO",
    "IT/Admin": "RO",
  },
  // The Field Engineer writes D11.3 and submits it; the client confirms
  // each feature and signs it, which locks it (extraApprovers).
  "D11.3": {
    Client: "RW",
    PM: "RO",
    LE: "RO",
    IO: "RO",
    QA: "RO",
    LFE: "RW",
    LO: "RO",
    "IT/Admin": "RO",
  },
  // The Logistics Officer prepares D11.4 (`writers`); the client signs it
  // first, or sends it back (extraApprovers), and the HE countersigns,
  // which approves it.
  "D11.4": {
    Client: "RW",
    PM: "RO",
    LE: "RO",
    HE: "RA",
    IO: "RO",
    QA: "RO",
    LFE: "RO",
    LO: "RW",
    "IT/Admin": "RO",
  },
  "D11.5": { PM: "RO", FO: "RW", HE: "RA", LO: "RO", "IT/Admin": "RO" },
  D12: { PM: "RO", CR: "RW" },
  // The sheet's only signature is the PM's, so the PM approves D12.1
  // (PERMISSIONS.md gave RO), as the HE does D10.2 and D10.5.
  "D12.1": {
    Client: "RO",
    PM: "RA",
    LE: "RO",
    QA: "RO",
    LFE: "RW",
    LO: "RO",
    "IT/Admin": "RO",
  },
  // The operator and the client's manager sign on the Field Engineer's
  // screen, and nobody approves: submitting locks it.
  "D12.2": {
    Client: "RO",
    PM: "RO",
    LE: "RO",
    QA: "RO",
    LFE: "RW",
    LO: "RO",
    "IT/Admin": "RO",
  },
  // No signature and no approver: submitting locks it.
  "D12.3": {
    Client: "RO",
    PM: "RW",
    LE: "RO",
    QA: "RO",
    LFE: "RO",
    LO: "RO",
    "IT/Admin": "RO",
  },
  "D12.4": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    HE: "RA",
    QA: "RW",
    LFE: "RO",
    LO: "RO",
    "IT/Admin": "RO",
  },
  "D12.5": {
    PM: "RA",
    LE: "RO",
    FO: "RW",
    HE: "RO",
    QA: "RO",
    LO: "RO",
    "IT/Admin": "RW",
  },
  "MDS.1.1": {
    Client: "RO",
    OM: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RO",
    HE: "RO",
    LFE: "RO",
    LO: "RO",
    CR: "RO",
    "IT/Admin": "RO",
    MKT: "RW",
  },
  "MDS.1.2": {
    Client: "RO",
    OM: "RO",
    PM: "RO",
    LE: "RO",
    AE: "RO",
    LD: "RO",
    HE: "RO",
    LFE: "RO",
    LO: "RO",
    CR: "RO",
    "IT/Admin": "RO",
    MKT: "RW",
  },
  "MDS.1.3": {
    Client: "RO",
    OM: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RO",
    LD: "RO",
    HE: "RO",
    LFE: "RO",
    LO: "RO",
    CR: "RO",
    "IT/Admin": "RO",
    MKT: "RW",
  },
  "RND.D1.1": {
    PM: "RO",
    LE: "RO",
    AE: "RW",
    LD: "RO",
    HE: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "RND.D1.2": {
    PM: "RO",
    LE: "RW",
    AE: "RO",
    LD: "RO",
    HE: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
  "P1.0": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P2.0": { PM: "RO", LE: "RW", HE: "RA", CR: "RO" },
  "Pr2.1": { PM: "RO", CR: "RO" },
  "P3.1": { Client: "RO", PM: "RO", LE: "RW", AE: "RO", HE: "RA", CR: "RO" },
  "P3.1a": { LE: "RW", AE: "RO", HE: "RA", CR: "RO" },
  "P3.1b": { LE: "RW", AE: "RO", LD: "RO", HE: "RA", CR: "RO" },
  "P3.2": { LE: "RW", AE: "RO", HE: "RA", CR: "RO" },
  "P3.2b": { LE: "RW", AE: "RO", HE: "RA", CR: "RO" },
  "P3.3": { LE: "RW", AE: "RO", LD: "RO", HE: "RA", CR: "RO" },
  "P4.1A": { LE: "RO", AE: "RW", HE: "RO", CR: "RO" },
  "P4.1B": { LE: "RO", AE: "RW", HE: "RO", CR: "RO" },
  "P4.1C": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.1D": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.2A": { LE: "RO", AE: "RW", HE: "RA", CR: "RO" },
  "P4.2B": { LE: "RO", AE: "RW", LD: "RO", HE: "RO", CR: "RO" },
  "P4.2C": { LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  "P4.2D": {
    Client: "RO",
    PM: "RO",
    LE: "RW",
    AE: "RO",
    LD: "RO",
    HE: "RA",
    QA: "RO",
    CR: "RO",
  },
  "P5.1A": { PM: "RO", LE: "RW", AE: "RO", HE: "RA", QA: "RO", CR: "RO" },
  "P5.1B": { PM: "RO", LE: "RW", AE: "RO", HE: "RA", QA: "RO", CR: "RO" },
  "P5.2": { LE: "RO", AE: "RW", LD: "RO", HE: "RO", CR: "RO" },
  "P5.3": { LE: "RO", AE: "RW", LD: "RO", HE: "RO", CR: "RO" },
  "P5.3.1": { LE: "RO", AE: "RW", LD: "RO", HE: "RO", CR: "RO" },
  "P5.4": { LE: "RO", AE: "RW", LD: "RO", HE: "RO", CR: "RO" },
  "P5.4.1": { PM: "RO", LE: "RO", AE: "RW", LD: "RO", HE: "RA", CR: "RO" },
  P6: { PM: "RO", LE: "RO", AE: "RW", LD: "RO", HE: "RA", QA: "RO", CR: "RO" },
  // Tier 3 tools, which a Tier 3 project uses in place of or next to the
  // Tier 1 ones.
  "T3.D1.8a": {
    OM: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RW",
    LD: "RO",
    HE: "RO",
    QA: "RO",
    "IT/Admin": "RO",
  },
  "T3.D2.2a": {
    Client: "RO",
    OM: "RW",
    PM: "RA",
    LE: "RO",
    AE: "RO",
    FO: "RO",
    CA: "RO",
    HE: "RO",
    CR: "RO",
  },
  "T3.D4.8a": {
    OM: "RO",
    PM: "RA",
    LE: "RO",
    AE: "RW",
    LD: "RO",
    HE: "RO",
    CR: "RO",
  },
  "DT3.D6.5.0a": {
    PM: "RO",
    LE: "RA",
    AE: "RW",
    LD: "RO",
    HE: "RO",
    QA: "RO",
    CR: "RO",
  },
  "DT3.D6.5.1a": {
    PM: "RO",
    LE: "RA",
    AE: "RW",
    LD: "RO",
    HE: "RO",
    QA: "RO",
    CR: "RO",
  },
  "T3.D6.10a": {
    Client: "RO",
    PM: "RO",
    LE: "RA",
    AE: "RW",
    LD: "RO",
    HE: "RA",
    CR: "RO",
  },
  // PERMISSIONS.md has no rows for these two. Each has the access of the
  // Tier 1 tool it replaces, D1.3 and D1.15.
  "T3.D1.3a": { OM: "RW", PM: "RA", CA: "RO", CR: "RO", "IT/Admin": "RO" },
  "T3.D1.15a": {
    Client: "RO",
    OM: "RO",
    PM: "RA",
    LE: "RW",
    FO: "RO",
    CA: "RO",
    CR: "RO",
    "IT/Admin": "RO",
  },
} satisfies Record<string, Partial<Record<Role, Access>>>

type Row = Partial<Record<Role, Access>>

export function accessRow(
  toolId: string,
  table: Record<string, Row> = permissionMatrix
): Row | undefined {
  return Object.hasOwn(table, toolId) ? table[toolId] : undefined
}

// Who approves (locks) a tool is decided with the tool, not read from RA:
// a tool may name a role that only reads it. The PM approves D1.2 and sends
// D1.4 (its approval), as agreed on the 24 Oct 2026 onboarding call. D1.5 and
// D1.6 have no approver: the OM's own step locks each. See
// docs/WB01_PERMISSIONS/_.md. The PM, as Head of Finance, approves D3.11
// by signing it, though the matrix has them only read it. The HE fills in
// D4.2's conflict check and approves it by signing, and approves D4.3 by
// signing, though the matrix has them only read both. The client answers
// D11.3's acknowledgements and signs it, which approves it, or sends it
// back, though the matrix has them write it; they sign D11.4 before the HE
// countersigns, or send it back.
export const extraApprovers = new Map<string, readonly Role[]>([
  ["D1.2", ["PM"]],
  ["D1.4", ["PM"]],
  ["D3.11", ["PM"]],
  ["D4.2", ["HE"]],
  ["D4.3", ["HE"]],
  ["D4.7", ["PM"]],
  ["D11.3", ["Client"]],
  ["D11.4", ["Client"]],
])

// Who writes a tool is decided with the tool too. A review that the matrix
// gives no writer is filled in by the role that reviews it: the PM writes,
// signs and submits D2.3 (RA), the FO D2.4 and the HE D2.5, which locks it,
// since nobody else approves it. The PM, as Head of Finance, writes D3.5
// (RA), and its `writers` leaves the FO only reading it. The PM prepares and
// signs D4.5 (RA), and its `writers` leaves the LE only reading it. The PM
// fills in, signs and submits D6.11 (RA), which locks it.
export const extraWriters = new Map<string, readonly Role[]>([
  ["D2.3", ["PM"]],
  ["D2.4", ["FO"]],
  ["D2.5", ["HE"]],
  ["D3.5", ["PM"]],
  ["D4.5", ["PM"]],
  ["D6.11", ["PM"]],
])

// The roles that fill a tool in: those the matrix gives RW, and those named
// in `extraWriters`, in the order of the role list.
export function writingRoles(toolId: string): Role[] {
  const row = accessRow(toolId) ?? {}
  const extra = extraWriters.get(toolId) ?? []
  const only = tools.getTool(toolId)?.writers

  return roles.filter(
    (role) =>
      (row[role] === "RW" ||
        (row[role] !== undefined && extra.includes(role))) &&
      (!only || only.includes(role))
  )
}

// Roles that may ask for a change to a locked record although they only read
// it. The OM may ask for a change to the client's D1.1; the client makes it.
export const extraChangeRequesters = new Map<string, readonly Role[]>([
  ["D1.1", ["OM"]],
])
