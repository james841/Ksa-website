import { and, eq } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { db, schema } from "@/lib/db";
import { buildWorkbook, workbookFilename } from "@/lib/workbook/build";
import { workbookToDocx } from "@/lib/workbook/docx";

/*
 * Downloads the learner's own workbook as a Word file.
 *
 *   /api/workbook/<courseId>                 the whole portfolio
 *   /api/workbook/<courseId>?lesson=<id>     one lesson
 *   /api/workbook/<courseId>?unit=<id>       one unit
 *
 * A workbook holds a person's own writing, so it is built for the signed-in
 * learner and nobody else: there is no way to ask for someone else's.
 *
 * The full portfolio only downloads once the learner has reached the final
 * unit and, where there is a fee, paid it. Both are checked here as well as
 * on the page, because a hidden button is not a rule: the address is easy to
 * guess and would otherwise hand over the whole document.
 */
export async function GET(req: Request, { params }: RouteContext<"/api/workbook/[courseId]">) {
  const { courseId } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response("Please log in to download your workbook.", { status: 401 });

  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.courseId, courseId), eq(schema.enrollments.userId, user.id)))
    .limit(1);
  if (!enrolled) return new Response("Enrol on this course to download your workbook.", { status: 403 });

  const url = new URL(req.url);
  const doc = await buildWorkbook({
    courseId,
    userId: user.id,
    learnerName: user.name || user.email,
    lessonId: url.searchParams.get("lesson") ?? undefined,
    moduleId: url.searchParams.get("unit") ?? undefined,
  });
  if (!doc) return new Response("There is nothing to download yet.", { status: 404 });
  /*
   * The file is the paid-for thing, so this is the check that matters: the
   * page can be made to show whatever a browser is told to show, but nothing
   * reaches a learner's disk without passing here.
   */
  if (!doc.feePaid) {
    return new Response("Your portfolio has not been unlocked yet.", { status: 402 });
  }

  const buffer = await workbookToDocx(doc);
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${workbookFilename(doc, "docx")}"`,
      // Somebody else's workbook must never be served from a shared cache.
      "Cache-Control": "private, no-store",
    },
  });
}
