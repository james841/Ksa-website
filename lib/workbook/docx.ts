import "server-only";
import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import type { WorkbookDoc, WorkbookLesson } from "./build";

/*
 * Builds the Word document a learner downloads.
 *
 * It follows the course author's own layout: lesson title, outcome, the
 * practice question, then the inquiry fields, then the review line. The one
 * change is that the "[Type your response here]" slots arrive filled in.
 *
 * Generated in plain JavaScript so it works on serverless hosting, where there
 * is no Word and no LibreOffice to convert anything.
 */
const INK = "0B1433";
const BLUE = "2347E0";
const GREY = "5B6480";

const text = (s: string, o: Partial<{ bold: boolean; color: string; size: number; italics: boolean }> = {}) =>
  new TextRun({ text: s, bold: o.bold, color: o.color ?? INK, size: o.size ?? 22, italics: o.italics });

const label = (s: string) =>
  new Paragraph({ spacing: { before: 220, after: 60 }, children: [text(s, { bold: true, size: 21 })] });

const body = (s: string, o: { color?: string; italics?: boolean } = {}) =>
  new Paragraph({ spacing: { after: 100 }, children: [text(s, o)] });

/**
 * What the learner wrote, or a ruled space to write in by hand. An empty field
 * must still take up room: a printed workbook with no room to write is useless.
 */
function response(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return [0, 1, 2].map(
      () =>
        new Paragraph({
          spacing: { after: 140 },
          border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "C9CFDE", space: 6 } },
          children: [text(" ")],
        }),
    );
  }
  return trimmed.split(/\n+/).map((line) => body(line));
}

function lessonBlock(l: WorkbookLesson) {
  const out: Paragraph[] = [];
  out.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 360, after: 80 },
      children: [text(`${l.code ? `${l.code}  ` : ""}${l.title}`, { bold: true, size: 30 })],
    }),
  );
  if (l.unit) out.push(new Paragraph({ spacing: { after: 60 }, children: [text(l.unit, { color: GREY, size: 20 })] }));
  if (l.outcome) out.push(new Paragraph({ spacing: { after: 160 }, children: [text("Outcome  ", { bold: true, size: 20 }), text(l.outcome, { size: 20 })] }));

  if (l.question) {
    out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 80 }, children: [text("Practice before feedback", { bold: true, size: 24 })] }));
    for (const line of l.question.split(/\n+/)) out.push(body(line));
    l.options.forEach((opt, i) => {
      const letter = String.fromCharCode(65 + i);
      const picked = l.choice === i;
      out.push(
        new Paragraph({
          spacing: { after: 60 },
          indent: { left: 280 },
          children: [
            text(`${picked ? "☒" : "☐"} ${letter}  `, { bold: true, color: picked ? BLUE : GREY }),
            text(opt, picked ? { bold: true } : {}),
          ],
        }),
      );
    });
    if (l.task) out.push(body(l.task));
    // A multiple-choice question is answered by the tick above. Only a written
    // question needs space for prose, so only that one gets it.
    if (!l.options.length || l.answer.trim()) {
      out.push(label("Your answer"));
      out.push(...response(l.answer));
    }
  }

  if (l.fields.length) {
    out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 260, after: 80 }, children: [text("Develop your own inquiry", { bold: true, size: 24 })] }));
    if (l.intro) out.push(body(l.intro, { color: GREY }));
    for (const f of l.fields) {
      out.push(label(f.label));
      if (f.help) out.push(body(f.help, { color: GREY, italics: true }));
      out.push(...response(f.value));
    }
  }

  if (l.review) {
    out.push(new Paragraph({ spacing: { before: 200, after: 60 }, children: [text("Review  ", { bold: true, size: 20 }), text(l.review, { size: 20 })] }));
    out.push(new Paragraph({ spacing: { after: 120 }, children: [text("Learning reviewed: Yes / Not yet.    Own work: Saved / Pending with next action.", { color: GREY, size: 19 })] }));
  }
  return out;
}

export async function workbookToDocx(doc: WorkbookDoc) {
  const children: Paragraph[] = [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [text("Knowledge Space Academy", { color: BLUE, bold: true, size: 20 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [text(doc.courseTitle, { bold: true, size: 34 })] }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 320 },
      children: [text(`Topic Development Portfolio  ·  ${doc.learner}  ·  ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, { color: GREY, size: 20 })],
    }),
  ];
  for (const l of doc.lessons) children.push(...lessonBlock(l));

  const file = new Document({
    creator: "Knowledge Space Academy",
    title: `${doc.courseTitle} workbook`,
    styles: { default: { document: { run: { font: "Calibri", size: 22, color: INK } } } },
    sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } }, children }],
  });
  return Packer.toBuffer(file);
}
