CREATE TYPE "public"."usage_bucket" AS ENUM('burst', 'chat_daily', 'title_daily');--> statement-breakpoint
CREATE TABLE "usage_counter" (
	"user_id" text NOT NULL,
	"bucket" "usage_bucket" NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"used" integer NOT NULL,
	CONSTRAINT "usage_counter_user_id_bucket_pk" PRIMARY KEY("user_id","bucket"),
	CONSTRAINT "usage_counter_used_nonneg" CHECK ("usage_counter"."used" >= 0)
);
--> statement-breakpoint
ALTER TABLE "usage_counter" ADD CONSTRAINT "usage_counter_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Seed today's chat usage from messages so deploy day does not hand everyone a fresh 5.
-- messages.created_at is timestamp without time zone, written by now() in a UTC session.
-- The join drops orphan messages, since messages.user_id has no FK and would violate this one.
INSERT INTO "usage_counter" ("user_id", "bucket", "window_start", "used")
SELECT m."user_id", 'chat_daily',
       date_bin('1 day', now(), '2000-01-01 17:00:00+00'),
       LEAST(count(*), 5)
FROM "messages" m
JOIN "user" u ON u."id" = m."user_id"
WHERE m."role" = 'user'
  AND m."created_at" >= (date_bin('1 day', now(), '2000-01-01 17:00:00+00') AT TIME ZONE 'UTC')
GROUP BY m."user_id"
ON CONFLICT DO NOTHING;
