// D6.5, Master Revision Log: the PM's list of every change the client asked
// for in a review round, once per round after that round's D6.4 locks.
export const REVISION_LOG = "D6.5"

export const PENDING = "Pending"

export const revisionStatuses = [PENDING, "Approved", "Rejected", "Aborted"]

export const YES = "Yes"

export const yesNo = [YES, "No"]

// The Source each starting row names: a D6.3 comment, then a D6.4 request.
export const FROM_MEETING = "D6.3 Meeting"

export const FROM_FORM = "D6.4 Form"
