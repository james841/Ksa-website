/*
 * The end-of-course evaluation, as the course author wrote it.
 *
 * Thirteen questions in three parts, every one optional. It is shown once a
 * learner has finished the course and has no bearing on anything they have
 * earned or paid for: the author is explicit that it must not gate the
 * portfolio, the badge or completion itself, and that completion must not gate
 * it either.
 *
 * The wording lives here so it can be changed without a database migration.
 * Changing a question's meaning means raising VERSION, so answers given to the
 * old wording are not quietly counted as answers to the new one.
 */
export const VERSION = "1.0";

export const INTRO =
  "Thank you for completing this course. At Knowledge Space Academy, we are committed to making research education accessible, engaging and intellectually enriching. Please share your honest feedback to help us improve the learning experience for future researchers.";

export const CONFIRMATION =
  "Thank you for sharing your learning experience. Your feedback helps Knowledge Space Academy make research education more accessible, meaningful and effective.";

export type EvalQuestion = {
  id: string;
  kind: "likert" | "rating" | "choice" | "text";
  prompt: string;
  /** The heading this question opens, when it opens one. */
  section?: string;
  options?: { value: string; label: string }[];
};

const AGREEMENT = [
  { value: "1", label: "Strongly disagree" },
  { value: "2", label: "Disagree" },
  { value: "3", label: "Neutral" },
  { value: "4", label: "Agree" },
  { value: "5", label: "Strongly agree" },
  { value: "NA", label: "Not applicable" },
];

export const QUESTIONS: EvalQuestion[] = [
  { id: "Q01", kind: "likert", section: "Learning experience", prompt: "The course content and instructions were clear and easy to follow.", options: AGREEMENT },
  { id: "Q02", kind: "likert", prompt: "The course deepened my understanding of the research concepts covered.", options: AGREEMENT },
  { id: "Q03", kind: "likert", prompt: "The course helped me understand the reasoning behind research decisions.", options: AGREEMENT },
  { id: "Q04", kind: "likert", prompt: "The interactive practice activities made my learning more engaging and meaningful.", options: AGREEMENT },
  { id: "Q05", kind: "likert", prompt: "The explanations and feedback helped me improve my understanding.", options: AGREEMENT },
  { id: "Q06", kind: "likert", prompt: "The course was effectively designed for independent, self-paced learning.", options: AGREEMENT },
  { id: "Q07", kind: "likert", prompt: "I feel better equipped to apply what I have learned to my own research.", options: AGREEMENT },
  { id: "Q08", kind: "likert", prompt: "The learning platform was easy to navigate and use.", options: AGREEMENT },
  { id: "Q09", kind: "likert", prompt: "The course provided meaningful value for the time I invested in completing it.", options: AGREEMENT },
  {
    id: "Q10",
    kind: "rating",
    section: "Overall experience",
    prompt: "How would you rate your overall course experience?",
    options: [
      { value: "1", label: "Very poor" },
      { value: "2", label: "Poor" },
      { value: "3", label: "Fair" },
      { value: "4", label: "Good" },
      { value: "5", label: "Excellent" },
    ],
  },
  {
    id: "Q11",
    kind: "choice",
    prompt: "Would you recommend this course to other researchers or students?",
    options: [
      { value: "yes", label: "Yes" },
      { value: "maybe", label: "Maybe" },
      { value: "no", label: "No" },
    ],
  },
  { id: "Q12", kind: "text", section: "Help us improve", prompt: "What was the most valuable aspect of this course for you?" },
  { id: "Q13", kind: "text", prompt: "What could we improve to make this course more effective and valuable?" },
];

/**
 * Keeps only answers this questionnaire actually asks for, with values it
 * actually offers. Run on the server: a form can be made to say anything.
 */
export function cleanAnswers(raw: Iterable<[string, FormDataEntryValue]>) {
  const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
  const out: Record<string, string | number> = {};
  for (const [id, value] of raw) {
    const q = byId.get(id);
    if (!q) continue;
    const text = String(value).trim();
    if (!text) continue;
    if (q.kind === "text") {
      out[id] = text.slice(0, 4000);
      continue;
    }
    if (!q.options?.some((o) => o.value === text)) continue;
    // Scores are stored as numbers so they can be averaged; "NA" stays a word
    // and is left out of any average, which is what the author asked for.
    out[id] = /^\d+$/.test(text) ? Number(text) : text;
  }
  return out;
}
