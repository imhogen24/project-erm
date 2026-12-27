"use client"

import type { ComponentProps } from "react"

import { TickTiles } from "@/components/projects/tick-tiles"
import { roleNames, teamRoles, type TeamRole } from "@/lib/role-names"

const tiles = teamRoles.map((role) => ({
  value: role,
  name: role,
  detail: roleNames[role],
}))

// The roles a student can hold, ticked one by one. A person can hold several.
export function RoleTiles({
  label = "Academy Role",
  ...props
}: Omit<ComponentProps<typeof TickTiles<TeamRole>>, "label" | "tiles"> & {
  label?: string
}) {
  return <TickTiles {...props} label={label} tiles={tiles} />
}
