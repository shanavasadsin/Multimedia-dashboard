CREATE TABLE IF NOT EXISTS "workspace_state" (
  "id" integer PRIMARY KEY NOT NULL,
  "revision" integer NOT NULL DEFAULT 0,
  "data" text NOT NULL
);
