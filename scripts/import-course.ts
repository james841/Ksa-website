/**
 * Loads a whole course from a content file into the database.
 *
 *   npm run course:import                       (dry run: says what it would do)
 *   npm run course:import -- --go               (actually writes)
 *   npm run course:import -- --file content/other-course.json --go
 *
 * Safe to run again. Units are matched by their position and lessons by their
 * code (U01L01 and so on), so a second run updates the wording in place instead
 * of creating a second copy of the course. Anything added in the admin that the
 * file does not mention is left alone: video links, durations, prices, the
 * cover image, uploaded resources and every learner's progress and answers.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../lib/db/schema";
import type { LessonWorkbook, LessonClinic, PracticeActivity } from "../lib/db/schema";

// Its own connection: the one the website uses is server-only and refuses to
// load in a plain script. DIRECT_DATABASE_URL comes first because this writes a
// few hundred rows in a row, which is what a direct connection is for; the
// pooled one the website uses is built for short requests.
const connectionString = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
const pool = new Pool({
  connectionString,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
});
const db = drizzle(pool, { schema });

type Lesson = {
  code: string;
  title: string;
  outcome?: string;
  prompt?: string;
  videoNote?: string;
  body: string;
  practice?: { question: string; options?: string[]; task?: string; answerIndex?: number; explanation?: string; activity?: PracticeActivity };
  workbook?: LessonWorkbook;
  clinic?: LessonClinic;
  applyTask?: string;
  review?: string;
};
type Unit = { number: number; title: string; intro?: string; outcome?: string; lessons: Lesson[] };
type File = {
  course: { slug: string; title: string; subtitle?: string; summary?: string; description?: string };
  units: Unit[];
};

const args = process.argv.slice(2);
const go = args.includes("--go");
const fileArg = args[args.indexOf("--file") + 1];
const path = resolve(process.cwd(), args.includes("--file") && fileArg ? fileArg : "content/build-your-research-topic.json");

/** Rough reading time, so a learner can see what they are in for. */
const minutesFor = (l: Lesson) => {
  const words = [l.body, l.prompt, l.videoNote, l.applyTask, l.review, l.practice?.question].filter(Boolean).join(" ").split(/\s+/).length;
  return Math.max(3, Math.round(words / 170));
};

async function main() {
  if (!connectionString) {
    console.log("✗ No database address. Set DATABASE_URL in .env (and DATABASE_SSL=true for Supabase).");
    process.exit(1);
  }
  // Which database this is about to write to. There is more than one (your
  // computer and the live site), and content put in one is not in the other.
  const host = (() => {
    try {
      return new URL(connectionString).host;
    } catch {
      return "the address in .env";
    }
  })();

  const data = JSON.parse(readFileSync(path, "utf8")) as File;
  const lessonCount = data.units.reduce((a, u) => a + u.lessons.length, 0);
  console.log(`Writing to ${host}`);
  console.log(`Reading ${path}`);
  console.log(`"${data.course.title}": ${data.units.length} units, ${lessonCount} lessons\n`);
  if (!go) console.log("DRY RUN. Nothing is written. Add -- --go when the summary below looks right.\n");

  const [course] = await db.select().from(schema.courses).where(eq(schema.courses.slug, data.course.slug)).limit(1);
  if (!course) {
    console.log(`✗ No course with the address "${data.course.slug}".`);
    console.log(`  Create it first in Admin → Courses (any details will do; this only fills in the units and lessons),`);
    console.log(`  and give it exactly that address.`);
    process.exit(1);
  }
  console.log(`✓ Found the course "${course.title}"\n`);

  let newUnits = 0;
  let newLessons = 0;
  let updated = 0;

  for (const unit of data.units) {
    const position = unit.number - 1;
    const [existingUnit] = await db
      .select()
      .from(schema.courseModules)
      .where(and(eq(schema.courseModules.courseId, course.id), eq(schema.courseModules.position, position)))
      .limit(1);

    const unitValues = { title: `Unit ${unit.number}: ${unit.title}`, summary: unit.intro ?? null, outcome: unit.outcome ?? null };
    let unitId = existingUnit?.id;

    if (existingUnit) {
      console.log(`  Unit ${unit.number}  update  ${unit.title}`);
      if (go) await db.update(schema.courseModules).set(unitValues).where(eq(schema.courseModules.id, existingUnit.id));
    } else {
      console.log(`  Unit ${unit.number}  NEW     ${unit.title}`);
      newUnits++;
      if (go) {
        const [row] = await db
          .insert(schema.courseModules)
          .values({ ...unitValues, courseId: course.id, position })
          .returning({ id: schema.courseModules.id });
        unitId = row.id;
      }
    }

    for (const [i, lesson] of unit.lessons.entries()) {
      const [existing] = unitId
        ? await db
            .select({ id: schema.lessons.id })
            .from(schema.lessons)
            .where(and(eq(schema.lessons.courseId, course.id), eq(schema.lessons.code, lesson.code)))
            .limit(1)
        : [];

      // Note what is NOT here: videoUrl, isPreview, published, durationMinutes
      // when already set. Those belong to whoever set them in the admin.
      const values = {
        title: lesson.title,
        code: lesson.code,
        outcome: lesson.outcome ?? null,
        prompt: lesson.prompt ?? null,
        videoNote: lesson.videoNote ?? null,
        body: lesson.body,
        practice: lesson.practice ?? null,
        workbook: lesson.workbook ?? null,
        clinic: lesson.clinic ?? null,
        applyTask: lesson.applyTask ?? null,
        review: lesson.review ?? null,
        position: i,
      };

      if (existing) {
        updated++;
        if (go) await db.update(schema.lessons).set(values).where(eq(schema.lessons.id, existing.id));
      } else {
        newLessons++;
        console.log(`      ${lesson.code}  NEW   ${lesson.title}`);
        if (go && unitId) {
          await db.insert(schema.lessons).values({
            ...values,
            courseId: course.id,
            moduleId: unitId,
            durationMinutes: minutesFor(lesson),
            // The first lesson of the course is the free sample.
            isPreview: unit.number === 1 && i === 0,
          });
        }
      }
    }
  }

  // Lessons that were already in this course before the import keep working,
  // but they are not part of this file and nobody will update them from it.
  const strays = await db
    .select({ id: schema.lessons.id, title: schema.lessons.title })
    .from(schema.lessons)
    .where(and(eq(schema.lessons.courseId, course.id), isNull(schema.lessons.code)));
  if (strays.length) {
    console.log(`\n! ${strays.length} lesson(s) in this course did not come from the content file:`);
    for (const s of strays) console.log(`    ${s.title}`);
    console.log("  They were left untouched. Delete them in Admin → Courses if they are leftovers.");
  }

  console.log(`\n${go ? "Done" : "Would do"}: ${newUnits} new unit(s), ${newLessons} new lesson(s), ${updated} lesson(s) updated.`);
  if (!go) console.log("Run it again with -- --go to write these changes.");
  else console.log("Open Admin → Courses to add the video link to each lesson.");
  process.exit(0);
}

main().catch((e) => {
  console.error("\n✗ The import stopped:", e instanceof Error ? e.message : e);
  process.exit(1);
});
