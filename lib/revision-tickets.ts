// D6.7, Engineering Revision Tickets: the PM turns each change the round's
// D6.6 approved for execution into a CAD work order, once per round after
// that round's D6.6 locks, and the LD keeps each ticket's status.
export const REVISION_TICKETS = "D6.7"

export const cadTools = ["Autodesk Inventor", "AutoCAD", "Other"]

export const PENDING = "Pending"

export const DONE = "Done"

export const ticketStatuses = [PENDING, "In Progress", DONE]
