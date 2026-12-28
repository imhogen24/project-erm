import {
  files,
  notSystemPerson,
  people,
  projects,
} from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

// The portfolio page of a finished project: private until its leader shares it. The
// final approval makes it (createPortfolio), so a finished project always has one.
export const portfolios = pgTable(
  "portfolios",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .unique("portfolios_project_unique")
      .references(() => projects.id, { onDelete: "restrict" }),
    // The end of its address, /p/<code>. It never changes, so a link on a CV works
    // again once the page is shared again.
    code: text().notNull().unique("portfolios_code_unique"),
    // The leader's text about the project. Empty until it was saved for the first time.
    about: text(),
    // Goes up with every save of the text or the pictures, so two people never save
    // over each other.
    revision: integer().notNull().default(1),
    // Since when it is shared, and by whom. Both empty while it is private.
    sharedAt: timeColumn("shared_at"),
    sharedBy: personColumn("shared_by"),
  },
  (table) => [
    check("portfolios_code", sql`${table.code} ~ '^[a-km-np-z2-9]{12}$'`),
    check(
      "portfolios_about_length",
      sql`${table.about} IS NULL OR char_length(${table.about}) <= 1000`
    ),
    check("portfolios_revision", sql`${table.revision} >= 1`),
    check(
      "portfolios_shared",
      sql`(${table.sharedAt} IS NULL) = (${table.sharedBy} IS NULL)`
    ),
  ]
)

export type Portfolio = typeof portfolios.$inferSelect

// The pictures on the page, in the order they are shown.
export const portfolioPictures = pgTable(
  "portfolio_pictures",
  {
    // The end of the picture's public address. It is made for the page alone, so it
    // says nothing of the file.
    id: uuid().primaryKey().defaultRandom(),
    portfolioId: uuid("portfolio_id")
      .notNull()
      .references(() => portfolios.id, { onDelete: "restrict" }),
    // Counted from 1.
    place: integer().notNull(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "restrict" }),
    // Where it came from, such as "P1.1 Design Brief: System boundary & context diagram".
    source: text().notNull(),
    caption: text().notNull(),
  },
  (table) => [
    check("portfolio_pictures_place", sql`${table.place} BETWEEN 1 AND 6`),
    check(
      "portfolio_pictures_caption_length",
      sql`char_length(${table.caption}) BETWEEN 1 AND 200`
    ),
    uniqueIndex("portfolio_pictures_place_unique").on(
      table.portfolioId,
      table.place
    ),
    uniqueIndex("portfolio_pictures_file_unique").on(
      table.portfolioId,
      table.fileId
    ),
  ]
)

// Who agreed that their name is on the page of a project. No row means not agreed, and
// hiding a name deletes it. Only that person makes or deletes theirs.
export const portfolioNames = pgTable(
  "portfolio_names",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => portfolios.projectId, { onDelete: "restrict" }),
    personId: personColumn("person_id").notNull(),
    agreedAt: timeColumn("agreed_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.personId] }),
    check("portfolio_names_not_system", notSystemPerson(table.personId)),
  ]
)
