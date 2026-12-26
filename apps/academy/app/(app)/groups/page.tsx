import Link from "next/link"
import { notFound } from "next/navigation"
import type { ReactNode } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { ListSearch } from "@imhogen/ui/components/list-search"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf, type ColumnKind } from "@imhogen/ui/lib/column-widths"
import { cn } from "@imhogen/ui/lib/utils"
import { AppFrame } from "@/components/app-frame"
import { ChangeToLecturer } from "@/components/groups/change-to-lecturer"
import { AddAssociation, AddDepartment } from "@/components/groups/group-forms"
import { groupName, groupPath, GROUPS_PATH } from "@/lib/groups"
import { amStaff } from "@/lib/my-groups"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import { listGroups, type ListedGroup } from "@/server/supervisors/read-groups"

type Listed = {
  title: string
  // One of them, and several, in words.
  one: string
  many: string
  groups: ListedGroup[]
  searched: boolean
  add: ReactNode
}

// One box: its groups, each opening its page, and the button that adds one.
function GroupsBox({ title, one, many, groups, searched, add }: Listed) {
  const isDepartments = one === "department"
  const nameColumn = isDepartments ? "Department" : "Association"

  const columns = [
    "SN",
    nameColumn,
    ...(isDepartments ? ["University"] : []),
    "Contacts",
  ]

  const kinds: ColumnKind[] = [
    "serial",
    "text",
    ...(isDepartments ? (["long"] as const) : []),
    "short",
  ]

  return (
    <TableBox title={title}>
      {groups.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          drawing={searched ? "bracket" : "flange"}
          title={searched ? `No ${many} match the search` : `No ${many} yet`}
          description={
            searched ? undefined : `Press Add ${one} to list the first one.`
          }
        />
      ) : (
        <DataTable label={title} columns={columns} widths={widthsOf(kinds)}>
          {groups.map((group, index) => (
            <DataRow key={group.id}>
              <DataCell label="SN">
                <span className="tabular-nums">{index + 1}</span>
              </DataCell>
              <DataCell label={nameColumn}>
                <Link
                  href={groupPath(group.id)}
                  className="w-fit [overflow-wrap:anywhere] underline-offset-4 hover:underline"
                >
                  {groupName(group)}
                </Link>
              </DataCell>
              {isDepartments && (
                <DataCell label="University">
                  <span className="[overflow-wrap:anywhere]">
                    {group.university}
                  </span>
                </DataCell>
              )}
              <DataCell label="Contacts">
                <span
                  className={cn(
                    "tabular-nums",
                    group.contacts === 0 && "text-destructive"
                  )}
                >
                  {group.contacts}
                </span>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
      <div className="border-t border-foreground/20 p-4">{add}</div>
    </TableBox>
  )
}

// Every department and association whose contacts confirm supervisors. Only
// IMHOGEN's staff open it; anyone else gets the 404.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>
}) {
  const session = await requireSession()

  if (!(await amStaff())) {
    notFound()
  }

  const { q } = await searchParams
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? ""

  const { departments, associations } = await listGroups({
    ctx: { database: getDatabase(), actor: session.user.id },
    input: { search },
  })

  const searched = search !== ""

  return (
    <AppFrame current={GROUPS_PATH}>
      <PageSheet
        title="Departments and associations"
        actions={<ChangeToLecturer />}
        toolbar={
          <ListSearch
            label="Search departments and associations"
            placeholder="Search by name or university"
            query={search}
          />
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <GroupsBox
            title="Departments"
            one="department"
            many="departments"
            groups={departments}
            searched={searched}
            add={<AddDepartment />}
          />
          <GroupsBox
            title="Associations"
            one="association"
            many="associations"
            groups={associations}
            searched={searched}
            add={<AddAssociation />}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
