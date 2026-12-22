// D8.1, Job Process Sheet: the shift's work order, the third tool of each
// shift. The Workshop Supervisor hands tasks to the shift's briefed
// technicians and signs off each one finished; the Lead Engineer approves
// the shift.
export const JOB_PROCESS = "D8.1"

export const PENDING = "Pending"

export const DONE = "Done"

// A task left Pending at the end of the shift is typed again on the next
// shift's work order.
export const taskStatuses = [PENDING, DONE]
