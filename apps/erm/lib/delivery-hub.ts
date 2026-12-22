// D11, Master Delivery Database: the company-wide delivery page, read by
// role from the permission matrix's "D11" row.
export const DELIVERY_HUB = "D11"

// The workbook the delivery page follows, and the project page's anchor for
// it.
export const DELIVERY_WORKBOOK = "wb11"

// What a project shows before D11.1 locks.
export const NOT_DISPATCHED = "Not dispatched"

// How the machine arrived, from D11.2: whole once D11.2 locks, or a point
// marked Damaged while it is fixed.
export const ARRIVED_INTACT = "Intact"

export const DAMAGE_BEING_FIXED = "Damage being fixed"

// Where the client's acceptance is, from D11.3.
export const ACCEPTANCE_NOT_STARTED = "Not started"

export const WAITING_ON_CLIENT = "Waiting on client"

export const ACCEPTED = "Accepted"

// How long a project stays on the page once its final billing is
// authorized (D11.5 locked).
export const KEPT_DAYS = 30
