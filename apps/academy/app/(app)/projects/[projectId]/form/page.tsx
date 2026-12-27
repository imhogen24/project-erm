import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { ProjectAnswers } from "@/components/projects/project-answers"
import { ProjectForm } from "@/components/projects/project-form"
import { dayOf } from "@/lib/project-calendar"
import { formPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext } from "@/lib/projects"
import { linkOf } from "@/server/linked/links"
import { calendarsOf, latestStart } from "@/server/projects/calendar-rows"
import { groupShown, listTeamGroups } from "@/server/projects/team-group"
import { mayChangeForm } from "@/server/projects/with-project"

// The saved project form. The leader changes it until the first phase has been
// submitted; everyone else on the project reads it.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)
  const { project, details } = opened
  const { database } = await myContext()

  const [group, groups, { open, agreed }, link] = await Promise.all([
    groupShown(database, details),
    listTeamGroups(database),
    calendarsOf(database, projectId),
    linkOf(database, projectId),
  ])

  return (
    <AppFrame project={opened} current={formPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Project form"
      >
        {mayChangeForm(opened) ? (
          <ProjectForm
            startsAs={{
              title: project.name,
              problemStatement: details.problemStatement,
              academicLevel: details.academicLevel,
              defenceDate: details.defenceDate,
              durationWeeks: String(details.durationWeeks),
              output: details.output,
              researchFirst:
                details.researchFirst === null
                  ? ""
                  : details.researchFirst
                    ? "yes"
                    : "no",
              teamKind: details.teamKind,
              group,
            }}
            rules={{
              today: dayOf(new Date()),
              saved: {
                track: project.serviceTrack,
                defenceDate: details.defenceDate,
                calendarStart: latestStart(open, agreed),
              },
            }}
            {...groups}
            keepsRoute={link !== undefined}
            target={{
              projectId,
              code: project.requestId,
              revision: details.revision,
            }}
          />
        ) : (
          <ProjectAnswers
            code={project.requestId}
            answers={{ ...details, title: project.name, group: group || null }}
          />
        )}
      </PageSheet>
    </AppFrame>
  )
}
