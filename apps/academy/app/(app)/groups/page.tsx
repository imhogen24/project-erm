import Link from "next/link"
import { notFound } from "next/navigation"
import type { ReactNode } from "react"

import { ListSearch } from "@imhogen/ui/components/list-search"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { ChangeToLecturer } from "@/components/groups/change-to-lecturer"
import { AddAssociation, AddDepartment } from "@/components/groups/group-forms"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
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
  const name = isDepartments ? "Department" : "Association"

  return (
    <LookBlock title={title} count={groups.length || undefined} foot={add}>
      {groups.length === 0 ? (
        <LookNothing
          title={searched ? `No ${many} match the search` : `No ${many} yet`}
          description={
            searched ? undefined : `Press Add ${one} to list the first one.`
          }
        />
      ) : (
        <LookList
          label={title}
          columns={{ name, facts: ["Contacts"] }}
          template="minmax(0, 1fr) max-content"
        >
          {groups.map((group) => (
            <LookListRow
              key={group.id}
              opens
              name={
                <LookListName label={name}>
                  <Link
                    href={groupPath(group.id)}
                    className="look-list-title stretched-link"
                  >
                    {groupName(group)}
                  </Link>
                  {isDepartments && (
                    <span className="[overflow-wrap:anywhere]">
                      {group.university}
                    </span>
                  )}
                </LookListName>
              }
              facts={
                <LookListFact label="Contacts" says>
                  <span
                    className={
                      group.contacts === 0
                        ? "look-ink-wrong tabular-nums"
                        : "tabular-nums"
                    }
                  >
                    {group.contacts}
                  </span>
                </LookListFact>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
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
            placeholder="Name or university"
            query={search}
          />
        }
      >
        <div className="look-page">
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
