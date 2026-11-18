CREATE TABLE "lesson_answers" (
	"user_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"choice" integer,
	"answer" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_answers_user_id_lesson_id_pk" PRIMARY KEY("user_id","lesson_id")
);
--> statement-breakpoint
ALTER TABLE "course_modules" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "prompt" text;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "video_note" text;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "practice" jsonb;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "apply_task" text;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "review" text;--> statement-breakpoint
ALTER TABLE "lesson_answers" ADD CONSTRAINT "lesson_answers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_answers" ADD CONSTRAINT "lesson_answers_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_answers" ADD CONSTRAINT "lesson_answers_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_answers_course_idx" ON "lesson_answers" USING btree ("course_id");