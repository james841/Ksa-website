ALTER TABLE "enrollments" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrollments" ADD COLUMN "reminder_count" integer DEFAULT 0 NOT NULL;