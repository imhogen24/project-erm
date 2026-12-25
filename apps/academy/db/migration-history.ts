// Academy keeps its history in a schema of its own, so its migrations can
// never be mistaken for the ERM's (erm_migrations).
export const migrationsSchema = "academy_migrations"

export const migrationsTable = "__drizzle_migrations"
