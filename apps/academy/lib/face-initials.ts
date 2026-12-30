import { initialsOf } from "@imhogen/engine/fields/initials"

// What stands before a name and is no part of it, one or more: "Prof. Dr. Ama Owusu".
const TITLES = /^(?:(?:Dr|Prof|Ing|Engr|Mr|Mrs|Ms|Rev)\.\s+)+/i

// The letters on a person's face, the same wherever Academy draws one: "Dr. K.
// Mensah-Bonsu" is KM.
export const faceInitials = (name: string) =>
  initialsOf(name.trim().replace(TITLES, ""))
