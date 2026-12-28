import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Metadata } from "next"
import Image from "next/image"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { PictureView } from "@imhogen/ui/components/picture-view"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import { authPage } from "@/lib/auth-page"
import { shownResultNames, teamOf } from "@/lib/portfolio"
import { publicPicturePath } from "@/lib/project-paths"
import { enterPortfolio } from "@/lib/public-portfolio"

type Props = { params: Promise<{ code: string }> }

// Whoever may not see the page gets no title either.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shown } = await enterPortfolio((await params).code)

  return {
    title: `${shown.title} · IMHOGEN Academy`,
    robots: { index: false, follow: false },
  }
}

// One finished project for anyone who has its link, such as an employer. It says only
// what `readPublicPortfolio` gives. Its links are ordinary ones and not the router's,
// which would keep a copy of a page that can be withdrawn.
export default async function Page({ params }: Props) {
  const { code } = await params
  const { shown, backTo } = await enterPortfolio(code)

  return (
    <div className="drafting-grid min-h-svh py-[var(--inset)]">
      <main className="table-home flex flex-col gap-[var(--inset)]">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the router would keep a copy of a page that can be withdrawn */}
        <a
          href="/"
          className="w-fit px-4 outline-none focus-visible:bg-primary/10 sm:px-0"
        >
          <Image
            src="/logo.png"
            alt={authPage.name}
            width={128}
            height={31}
            priority
            className="h-auto w-28 lg:w-32"
          />
        </a>
        <PageSheet
          title={shown.title}
          below={
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
              <Badge variant="secondary" className="whitespace-normal">
                {shown.route}
              </Badge>
              <Badge variant="secondary">Approved project</Badge>
              {shown.finishedOn && (
                <span>Final approval {shownDay(shown.finishedOn)}</span>
              )}
            </div>
          }
        >
          <div className="@container relative flex flex-col gap-6">
            {backTo && (
              <div
                role="status"
                className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
              >
                <p className="font-medium">
                  Private. Only people on this project can see this page.
                </p>
                <a href={backTo} className="w-fit underline underline-offset-4">
                  Back to Portfolio
                </a>
              </div>
            )}
            <TableBox title="Project">
              <FieldGrid>
                <FieldItem label="Kind of project">
                  <Line>{shown.kind}</Line>
                </FieldItem>
                <FieldItem label="Where">
                  <Line typed>{shown.where}</Line>
                </FieldItem>
              </FieldGrid>
            </TableBox>
            {shown.about !== "" && (
              <TableBox title="About the project">
                <p className="max-w-[75ch] p-4 text-base [overflow-wrap:anywhere] whitespace-pre-line">
                  {shown.about}
                </p>
              </TableBox>
            )}
            {shown.pictures.length > 0 && (
              <TableBox title="Pictures">
                <ul className="grid gap-6 p-4 @3xl:grid-cols-2">
                  {shown.pictures.map(({ id, caption }) => (
                    <li key={id} className="flex min-w-0 flex-col gap-2">
                      <PictureView
                        src={publicPicturePath(code, id)}
                        label={caption}
                      />
                      <Line typed>{caption}</Line>
                    </li>
                  ))}
                </ul>
              </TableBox>
            )}
            <TableBox title="Team">
              <p className="p-4">{teamOf(shown.students)}</p>
              {shown.team.length > 0 && (
                <div className="border-t border-foreground/20">
                  <DataTable
                    label="Team"
                    columns={["Name", "Role"]}
                    widths={widthsOf(["text", "long"])}
                  >
                    {shown.team.map(({ name, roles }, index) => (
                      <DataRow key={index}>
                        <DataCell label="Name">
                          <Line typed>{name}</Line>
                        </DataCell>
                        <DataCell label="Role">
                          <Line>{roles.join(", ")}</Line>
                        </DataCell>
                      </DataRow>
                    ))}
                  </DataTable>
                </div>
              )}
            </TableBox>
            {shown.supervisor !== undefined && (
              <TableBox title="Supervisor">
                <p className="p-4 [overflow-wrap:anywhere]">
                  {shown.supervisor}
                </p>
              </TableBox>
            )}
            <TableBox title="Phases">
              <DataTable
                label="Phases"
                columns={["Phase", "Result"]}
                widths={widthsOf(["long", "text"])}
              >
                {shown.phases.map(({ name, result, day }) => (
                  <DataRow key={name}>
                    <DataCell label="Phase">
                      <Line>{name}</Line>
                    </DataCell>
                    <DataCell label="Result">
                      <Line>{result ? shownResultNames[result] : "-"}</Line>
                      {day && <Line quiet>{shownDay(day)}</Line>}
                    </DataCell>
                  </DataRow>
                ))}
              </DataTable>
            </TableBox>
          </div>
        </PageSheet>
      </main>
    </div>
  )
}
