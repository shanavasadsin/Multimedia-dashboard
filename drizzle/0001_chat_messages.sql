CREATE TABLE IF NOT EXISTS "chat_messages" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "thread" text NOT NULL,
  "sender_key" text NOT NULL,
  "sender_name" text NOT NULL,
  "body" text NOT NULL DEFAULT '',
  "file" text,
  "created" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_thread_message_idx" ON "chat_messages" ("thread","id");
