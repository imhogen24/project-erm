import { Inngest } from "inngest"

// The id is Academy's own, so its jobs never mix with the ERM's. Reads
// INNGEST_SIGNING_KEY, or INNGEST_DEV for the local dev server, on first use.
export const inngest = new Inngest({ id: "academy" })
