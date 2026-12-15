import {
  pgTable,
  pgEnum,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  uniqueIndex,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* Enums                                                               */
/* ------------------------------------------------------------------ */

export const userRole = pgEnum("user_role", ["user", "admin"]);
export const userStatus = pgEnum("user_status", ["active", "suspended"]);
// What an admin team member can open (see lib/auth/permissions.ts). Empty for normal users.
export const staffRole = pgEnum("staff_role", ["super_admin", "admin", "content_editor", "course_manager", "support", "marketing"]);
export const tokenType = pgEnum("token_type", ["verify_email", "reset_password"]);
export const subscriptionStatus = pgEnum("subscription_status", ["subscribed", "unsubscribed"]);
export const quoteStatus = pgEnum("quote_status", ["new", "in_progress", "responded", "closed"]);
export const webinarStatus = pgEnum("webinar_status", ["draft", "published", "cancelled"]);
export const courseStatus = pgEnum("course_status", ["draft", "coming_soon", "published", "archived"]);
export const courseLevel = pgEnum("course_level", ["all", "beginner", "intermediate", "advanced"]);
export const enrollmentMode = pgEnum("enrollment_mode", ["open", "invite"]);
export const enrollmentSource = pgEnum("enrollment_source", ["self", "admin"]);
export const mediaVisibility = pgEnum("media_visibility", ["public", "private"]);
// Course payments taken through PayFast.
export const paymentStatus = pgEnum("payment_status", ["pending", "paid", "failed", "cancelled"]);
export const campaignAudience = pgEnum("campaign_audience", [
  "all_subscribers",
  "webinar_registrants",
  "course_learners",
]);
export const campaignStatus = pgEnum("campaign_status", [
  "draft",
  "scheduled",
  "sending",
  "sent",
  "failed",
]);
export const recipientStatus = pgEnum("recipient_status", [
  "queued",
  "sent",
  "delivered",
  "bounced",
  "complained",
  "failed",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
};

/* ------------------------------------------------------------------ */
/* Accounts                                                            */
/* ------------------------------------------------------------------ */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: userRole("role").default("user").notNull(),
    staffRole: staffRole("staff_role"),
    // Admin team members only: email alerts for their part of the console.
    notifyByEmail: boolean("notify_by_email").default(true).notNull(),
    status: userStatus("status").default("active").notNull(),
    country: text("country"),
    phone: text("phone"),
    institution: text("institution"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    // "google" when the account was made by signing in with Google. Such accounts
    // have no password the person knows; they can still set one with "forgot
    // password" if they ever want to sign in the ordinary way.
    oauthProvider: text("oauth_provider"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email), index("users_created_idx").on(t.createdAt)],
);

export const sessions = pgTable(
  "sessions",
  {
    // sha256 hash of the cookie token. The raw token is never stored.
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // When this session was last used. A session that goes quiet for longer than
    // the idle window is treated as ended, even though expires_at is weeks away.
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    userAgent: text("user_agent"),
    ip: text("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: tokenType("type").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("auth_tokens_hash_idx").on(t.tokenHash)],
);

/** Invitations to join the admin team. Only the sha256 of the link token is stored. */
export const staffInvites = pgTable(
  "staff_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    staffRole: staffRole("staff_role").notNull(),
    tokenHash: text("token_hash").notNull(),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: uuid("accepted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("staff_invites_token_idx").on(t.tokenHash), index("staff_invites_email_idx").on(t.email)],
);

/* ------------------------------------------------------------------ */
/* Marketing consent (kept separate from accounts on purpose)          */
/* ------------------------------------------------------------------ */

export const emailSubscriptions = pgTable(
  "email_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name"),
    status: subscriptionStatus("status").default("subscribed").notNull(),
    source: text("source").notNull(),
    consentText: text("consent_text").notNull(),
    consentedAt: timestamp("consented_at", { withTimezone: true }).defaultNow().notNull(),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    unsubscribeToken: text("unsubscribe_token").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("subs_email_idx").on(t.email),
    uniqueIndex("subs_token_idx").on(t.unsubscribeToken),
    index("subs_status_idx").on(t.status),
  ],
);

export const consentEvents = pgTable(
  "consent_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => emailSubscriptions.id, { onDelete: "cascade" }),
    action: text("action").notNull(), // subscribed | unsubscribed | resubscribed | bounced | complained
    source: text("source"),
    ip: text("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("consent_events_sub_idx").on(t.subscriptionId)],
);

/* ------------------------------------------------------------------ */
/* Quote enquiries                                                     */
/* ------------------------------------------------------------------ */

export const quoteRequests = pgTable(
  "quote_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    country: text("country").notNull(),
    phone: text("phone").notNull(),
    service: text("service").notNull(),
    description: text("description").notNull(),
    promoCode: text("promo_code"),
    status: quoteStatus("status").default("new").notNull(),
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    ip: text("ip"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("quotes_ref_idx").on(t.reference),
    index("quotes_status_idx").on(t.status),
    index("quotes_created_idx").on(t.createdAt),
  ],
);

export const quoteNotes = pgTable("quote_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  quoteId: uuid("quote_id")
    .notNull()
    .references(() => quoteRequests.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/* ------------------------------------------------------------------ */
/* Media                                                               */
/* ------------------------------------------------------------------ */

export const media = pgTable("media", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  width: integer("width"),
  height: integer("height"),
  visibility: mediaVisibility("visibility").default("public").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/* ------------------------------------------------------------------ */
/* Webinars                                                            */
/* ------------------------------------------------------------------ */

export const webinars = pgTable(
  "webinars",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    description: text("description").notNull().default(""),
    speakerName: text("speaker_name"),
    speakerTitle: text("speaker_title"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    meetingUrl: text("meeting_url"),
    meetingDetails: text("meeting_details"),
    capacity: integer("capacity"),
    coverImage: text("cover_image"),
    status: webinarStatus("status").default("draft").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("webinars_slug_idx").on(t.slug), index("webinars_starts_idx").on(t.startsAt)],
);

export const webinarRegistrations = pgTable(
  "webinar_registrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    webinarId: uuid("webinar_id")
      .notNull()
      .references(() => webinars.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attended: boolean("attended").default(false).notNull(),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("webinar_reg_unique").on(t.webinarId, t.userId)],
);

/* ------------------------------------------------------------------ */
/* Courses                                                             */
/* ------------------------------------------------------------------ */

export const courses = pgTable(
  "courses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    summary: text("summary").notNull(),
    description: text("description").notNull().default(""),
    outcomes: jsonb("outcomes").$type<string[]>().default([]).notNull(),
    category: text("category").notNull().default("Research skills"),
    level: courseLevel("level").default("all").notNull(),
    durationLabel: text("duration_label"),
    coverImage: text("cover_image"),
    instructorName: text("instructor_name"),
    instructorBio: text("instructor_bio"),
    status: courseStatus("status").default("draft").notNull(),
    enrollmentMode: enrollmentMode("enrollment_mode").default("open").notNull(),
    // "Low data friendly": every lesson can be followed with text notes or audio, without video.
    lowData: boolean("low_data").default(false).notNull(),
    // Price in cents (so 35000 is R350.00). Zero means the course is free.
    priceCents: integer("price_cents").default(0).notNull(),
    currency: text("currency").default("ZAR").notNull(),
    position: integer("position").default(0).notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("courses_slug_idx").on(t.slug)],
);

export const courseModules = pgTable(
  "course_modules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    summary: text("summary"),
    // What a learner should have by the end of the unit, in the course author's
    // own words. Shown at the top of the unit's first lesson.
    outcome: text("outcome"),
    /*
     * The unit recap: one video covering the unit's lessons together, shown
     * when the learner finishes the last one and from the contents list after
     * that. Pasted in the admin like any lesson video, so it can be a YouTube,
     * Vimeo or Bunny link.
     *
     * `recapNote` is what the recap covers in words. It stands in for the
     * video where there is none yet, and on a connection too slow for one.
     */
    recapVideoUrl: text("recap_video_url"),
    recapNote: text("recap_note"),
    position: integer("position").default(0).notNull(),
  },
  (t) => [index("modules_course_idx").on(t.courseId)],
);

/**
 * One practice question, as the course author wrote it.
 *
 * `question` is markdown and is always there. The rest is optional: add
 * `options` and `answerIndex` in the admin and the question becomes a tick-one
 * with instant feedback; leave them out and the learner answers in their own
 * words. Nothing here invents an answer the author did not give.
 */
/**
 * The "Develop your own inquiry" part of a lesson: the learner's own workbook.
 *
 * The client writes these as Word documents, one per unit. Rather than have a
 * learner download a blank file, type into it and try not to lose it, the same
 * fields are filled in on the lesson page and the finished Word document is
 * generated from what they wrote. The labels and help text are the author's.
 */
/** One box inside a repeating entry: a search log line, an audit row, an action. */
export type WorkbookSubField = {
  key: string;
  label: string;
  /** short: one line. long: a paragraph. date: a date. choice: one of `choices`. */
  kind?: "short" | "long" | "date" | "choice";
  choices?: string[];
};

export type WorkbookField = {
  key: string;
  label: string;
  /**
   * long: a paragraph. choice: one of `choices`. records: repeating entries.
   *
   * group: several boxes that repeat together, which is how a search log, a
   * literature map, the portfolio audit and the departure brief are all built.
   * Which of those it is depends on the three fields below:
   *   - `rows` set    → a fixed row per named item (the audit's 14 criteria)
   *   - `count` set   → a fixed number of numbered entries (three actions)
   *   - neither       → the learner adds as many entries as they need
   */
  kind: "long" | "choice" | "records" | "group";
  help?: string;
  choices?: string[];
  /** For `group`: the boxes that make up one entry. */
  fields?: WorkbookSubField[];
  /** For `group`: a named row per entry, in the author's order. */
  rows?: string[];
  /** For `group`: a fixed number of numbered entries. */
  count?: number;
  /** For `group`: what one entry is called, such as "Search" or "Action". */
  entryLabel?: string;
};

export type LessonWorkbook = {
  intro?: string;
  fields: WorkbookField[];
  /** The "I can…" line the learner confirms before moving on. */
  review?: string;
  confirm?: string;
};

/**
 * The Topic Refinement Clinic: a bank of starting topics a learner diagnoses,
 * each with the author's worked analysis held back until they have attempted it
 * or asked for the example outright.
 */
export type LessonClinic = {
  routes: { code: string; name: string }[];
  /** The questions asked before the analysis opens, in the author's words. */
  attemptFields?: { key: string; label: string; rows?: number }[];
  /** The questions asked after it opens. */
  reflectionFields?: { key: string; label: string; rows?: number }[];
  cases: {
    id: string;
    route: string;
    /** The starting topic presented for diagnosis. */
    patient: string;
    /** How the case arose, and what the learner has to work with. */
    context?: string;
    diagnosis: string;
    supervisorComment: string;
    treatment: string;
    recovery: string;
    clinicalLesson: string;
    /** What still has to be checked once the question has been revised. */
    verification?: string;
    reflectionPrompt?: string;
  }[];
};

/**
 * A staged practice activity: one situation at a time, each answered before the
 * next appears, ending on a short summary.
 *
 * The single question it replaces asked for one judgement and was over. Working
 * through three or six situations in sequence is the same idea applied under
 * changing conditions, which is what the course is actually teaching.
 *
 * Every label and every piece of feedback is content, not code, so an activity
 * can be rewritten without touching the component.
 */
export type PracticeOption = {
  text: string;
  /** Marked as a preferred answer. Several may be preferred in a pick-many stage. */
  correct?: boolean;
  /** What to say when this one is chosen. */
  feedback?: string;
};

/*
 * A piece of made-up evidence a learner reads before answering.
 *
 * The boundary line is the point of the exercise rather than a footnote: it
 * says what the card does not show, which is what the learner has to notice.
 */
export type PracticeEvidenceCard = {
  id: string;
  title: string;
  approach: string;
  finding: string;
  boundary: string;
};

export type PracticeStage = {
  /** Shown in the progress indicator, e.g. "Motivation". */
  label: string;
  /** Evidence to read before deciding. Marked as practice material, never real. */
  cards?: PracticeEvidenceCard[];
  /** The line above the cards, e.g. "These are practice cards, not publications." */
  cardsNote?: string;
  /*
   * A heading above the situation. Left out on a one-stage activity, where
   * the activity's own title is already the heading and a second one only
   * says the same thing twice.
   */
  title?: string;
  /** The situation, set apart from the question. */
  scenario?: string;
  /** An eyebrow over the situation card, e.g. "The research situation". */
  scenarioLabel?: string;
  question: string;
  /** "Select one or more options." and the like. */
  hint?: string;
  /** Checkboxes rather than one choice. */
  multiple?: boolean;
  /*
   * Some decisions have no single right answer: persist, adapt or reconsider
   * are all defensible, and the course says so. An open stage marks none of
   * its options preferred, so the learner is shown the reasoning to weigh
   * their choice against instead of being told they got it wrong.
   */
  open?: boolean;
  /** Several answers are each acceptable on their own, not as a set. */
  anyCorrect?: boolean;
  options: PracticeOption[];
  /*
   * A stage answered in writing rather than by choosing. There is nothing to
   * mark: the learner writes, commits, and is then shown a model response to
   * compare their own against. Some lessons are rewriting tasks, and turning
   * those into multiple choice would be inventing a question the course does
   * not ask.
   */
  write?: { key: string; label: string; help?: string; rows?: number }[];
  /** The model response, opened only once the learner has written their own. */
  model?: string;
  /** Said after checking, whatever was chosen. */
  explanation?: string;
};

export type PracticeActivity = {
  title: string;
  intro?: string;
  /** What one stage is called: "Decision", "Test", "Beginning". */
  stageWord?: string;
  /** "3-4 minutes", shown beside the title. */
  minutes?: string;
  stages: PracticeStage[];
  /** Headings for the two kinds of answer, and for the better one. */
  correctHeading: string;
  otherHeading: string;
  strongerHeading?: string;
  /** Heading used on an open stage, where no answer is the right one. */
  openHeading?: string;
  /** Heading above the model response on a written stage. */
  modelHeading?: string;
  checkLabel?: string;
  continueLabel?: string;
  finishLabel?: string;
  completion: {
    heading: string;
    subheading?: string;
    cards?: { label: string; text: string }[];
    takeawayHeading?: string;
    takeaway?: string;
    transition?: string;
    restartLabel?: string;
  };
};

export type LessonPractice = {
  question: string;
  options?: string[];
  /** What to do with the choice: "Choose one and explain why", and so on. */
  task?: string;
  answerIndex?: number;
  explanation?: string;
  /** When present, the lesson runs this instead of the single question. */
  activity?: PracticeActivity;
};

export const lessons = pgTable(
  "lessons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    moduleId: uuid("module_id")
      .notNull()
      .references(() => courseModules.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    // A short code from the course plan, such as U01L01. Used to match a lesson
    // when the course content is imported again, so an update never makes a
    // second copy of the same lesson.
    code: text("code"),
    videoUrl: text("video_url"),
    /*
     * A lesson follows the same rhythm all the way through the course:
     *   outcome      what you will be able to do
     *   prompt       the short opening, before any teaching
     *   video        the recording, with videoNote explaining what it shows
     *   body         the reading itself (markdown)
     *   practice     one question to attempt
     *   applyTask    what to do in your own work
     *   review       the sentence to check yourself against, and what is next
     * Keeping them apart, rather than as headings inside one block of text,
     * is what lets the page lay them out the same way every time and lets the
     * practice question actually be answered.
     */
    outcome: text("outcome"),
    prompt: text("prompt"),
    videoNote: text("video_note"),
    body: text("body").notNull().default(""),
    practice: jsonb("practice").$type<LessonPractice | null>(),
    workbook: jsonb("workbook").$type<LessonWorkbook | null>(),
    clinic: jsonb("clinic").$type<LessonClinic | null>(),
    applyTask: text("apply_task"),
    review: text("review"),
    durationMinutes: integer("duration_minutes"),
    isPreview: boolean("is_preview").default(false).notNull(),
    published: boolean("published").default(true).notNull(),
    position: integer("position").default(0).notNull(),
    ...timestamps,
  },
  (t) => [index("lessons_module_idx").on(t.moduleId), index("lessons_course_idx").on(t.courseId)],
);

export const lessonResources = pgTable("lesson_resources", {
  id: uuid("id").primaryKey().defaultRandom(),
  lessonId: uuid("lesson_id")
    .notNull()
    .references(() => lessons.id, { onDelete: "cascade" }),
  mediaId: uuid("media_id")
    .notNull()
    .references(() => media.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  allowDownload: boolean("allow_download").default(true).notNull(),
});

export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: enrollmentSource("source").default("self").notNull(),
    lastLessonId: uuid("last_lesson_id").references(() => lessons.id, { onDelete: "set null" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /*
     * When a learner was last nudged about going quiet, and how many times.
     *
     * The count is what stops a nudge becoming a nag: there is a small cap on
     * how many a learner can ever get for one course, and it is never reset.
     * Both live here rather than in a table of their own because there is at
     * most one of each per enrolment.
     */
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    reminderCount: integer("reminder_count").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("enrollment_unique").on(t.courseId, t.userId)],
);

/**
 * What a learner wrote when they attempted a lesson's practice question.
 *
 * One row per person per lesson: coming back and changing the answer replaces
 * it rather than adding another. These answers are the beginning of the Topic
 * Development Portfolio the course is building towards, so they are kept.
 */
export const lessonAnswers = pgTable(
  "lesson_answers",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    // The option they ticked, when the question has options.
    choice: integer("choice"),
    // What they typed, for a question answered in their own words.
    answer: text("answer").notNull().default(""),
    // Their workbook for this lesson: one entry per field key. This is what the
    // downloadable Word document is built from.
    fields: jsonb("fields").$type<Record<string, string> | null>(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] }), index("lesson_answers_course_idx").on(t.courseId)],
);

/**
 * Every save of a workbook, kept.
 *
 * `lesson_answers.fields` holds what a learner's answers are now; this holds
 * what they were. One row per save, carrying only the boxes that save changed,
 * so a learner who writes over an answer can still get the earlier one back
 * and nothing anyone writes is lost for good.
 *
 * It is written after the answers themselves and never instead of them: if
 * this insert fails the save still stands, only its history is missing.
 */
/**
 * What a learner told us about themselves before the course opened.
 *
 * One row per person, not per course: a returning learner is not asked for
 * their name and institution again. The answers are their own words, stored as
 * given, and the questions live in lib/learner-intake.ts so the form, the
 * server and the admin report all read the same list.
 *
 * `country` holds an ISO 3166-1 alpha-2 code, so a country that is renamed
 * later does not strand anyone's answer. `institution` is whatever they typed:
 * the document is explicit that affiliation is never guessed from an email
 * address.
 */
export const learnerProfiles = pgTable("learner_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** The answers, keyed by the field keys in lib/learner-intake.ts. */
  answers: jsonb("answers").$type<Record<string, string>>().notNull(),
  ...timestamps,
});

/**
 * What a learner said about this particular course before starting it: where
 * their research stands, what they came for, and what they find hardest.
 *
 * One row per enrolment, because the answers go stale against a different
 * course and a learner starting a second course is asked afresh.
 */
export const courseBaselines = pgTable(
  "course_baselines",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.courseId] }), index("baselines_course_idx").on(t.courseId)],
);

/**
 * How confident a learner felt about each of the six capabilities, asked
 * before they start and again at the end.
 *
 * `phase` is what makes the pair: the same six questions answered twice are
 * what "confidence change" is measured from. "Not sure" is kept as an answer
 * rather than scored, because it is not a 3 out of 5.
 */
export const confidenceResponses = pgTable(
  "confidence_responses",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    /** "before" at the start of the course, "after" on finishing it. */
    phase: text("phase").notNull(),
    /** Which instrument the answers belong to, so a later version is comparable. */
    version: text("version").notNull(),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.courseId, t.phase] }), index("confidence_course_idx").on(t.courseId)],
);

export const workbookRevisions = pgTable(
  "workbook_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    /** The boxes this save changed, and what they were set to. */
    values: jsonb("values").$type<Record<string, string>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("workbook_revisions_lesson_idx").on(t.userId, t.lessonId, t.createdAt)],
);

export type LessonAnswer = typeof lessonAnswers.$inferSelect;

/*
 * What a learner thought of a course, once they have finished it.
 *
 * One row per learner per course, replaced when they update it, so a person
 * cannot be counted twice. Answering is voluntary and partial answers are
 * kept: the course author asked for at least one question, not all thirteen.
 *
 * Deliberately separate from everything that decides access. Nothing here
 * affects completion, the portfolio or payment, and nothing there decides
 * whether this can be filled in.
 */
export const courseEvaluations = pgTable(
  "course_evaluations",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    /** Question id to answer, e.g. { Q01: 4, Q11: "yes", Q12: "…" }. */
    answers: jsonb("answers").$type<Record<string, string | number>>().notNull(),
    /** Which version of the questionnaire was answered. */
    version: text("version").default("1.0").notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.courseId] }), index("course_evaluations_course_idx").on(t.courseId)],
);

export type CourseEvaluation = typeof courseEvaluations.$inferSelect;

export const lessonProgress = pgTable(
  "lesson_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    completedAt: timestamp("completed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
);

export const courseInterest = pgTable(
  "course_interest",
  {
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.courseId, t.userId] })],
);

/* ------------------------------------------------------------------ */
/* Email campaigns                                                     */
/* ------------------------------------------------------------------ */

export const emailCampaigns = pgTable("email_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  subject: text("subject").notNull(),
  previewText: text("preview_text"),
  body: text("body").notNull(),
  audience: campaignAudience("audience").default("all_subscribers").notNull(),
  audienceRefId: uuid("audience_ref_id"),
  status: campaignStatus("status").default("draft").notNull(),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  totalRecipients: integer("total_recipients").default(0).notNull(),
  sentCount: integer("sent_count").default(0).notNull(),
  failedCount: integer("failed_count").default(0).notNull(),
  // Why a send stopped, so a failure explains itself in the admin instead of
  // leaving the campaign sitting on "sending" with nothing to go on.
  error: text("error"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  ...timestamps,
});

export const campaignRecipients = pgTable(
  "campaign_recipients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => emailCampaigns.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").references(() => emailSubscriptions.id, {
      onDelete: "set null",
    }),
    email: text("email").notNull(),
    providerId: text("provider_id"),
    status: recipientStatus("status").default("queued").notNull(),
    error: text("error"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("campaign_recipient_unique").on(t.campaignId, t.email),
    index("campaign_recipient_provider_idx").on(t.providerId),
  ],
);

/* ------------------------------------------------------------------ */
/* Editable website content                                            */
/* ------------------------------------------------------------------ */

export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const faqs = pgTable("faqs", {
  id: uuid("id").primaryKey().defaultRandom(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  position: integer("position").default(0).notNull(),
  published: boolean("published").default(true).notNull(),
  showOnHome: boolean("show_on_home").default(false).notNull(),
});

export const boardMembers = pgTable("board_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  affiliation: text("affiliation").notNull(),
  photo: text("photo"),
  position: integer("position").default(0).notNull(),
});

export const homeSlides = pgTable("home_slides", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  caption: text("caption"),
  href: text("href"),
  image: text("image").notNull(),
  position: integer("position").default(0).notNull(),
  published: boolean("published").default(true).notNull(),
});

/**
 * One row per attempt to pay for a course. The row is created before the
 * learner is sent to PayFast, and completed when PayFast tells us the payment
 * went through, so nothing depends on the learner coming back to the website.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").default("ZAR").notNull(),
    /*
     * What the money buys. "course" enrols the learner; "portfolio" releases
     * the Topic Development Portfolio for download at the end of the course.
     * Everything paid before this column existed was a course payment, which
     * is why that is the default.
     */
    purpose: text("purpose").$type<"course" | "portfolio">().default("course").notNull(),
    status: paymentStatus("status").default("pending").notNull(),
    provider: text("provider").default("payfast").notNull(),
    providerPaymentId: text("provider_payment_id"),
    email: text("email"),
    raw: jsonb("raw"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("payments_reference_idx").on(t.reference), index("payments_course_idx").on(t.courseId), index("payments_user_idx").on(t.userId)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    meta: jsonb("meta"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)],
);

/*
 * Visits, recorded by the website itself.
 *
 * This is the academy's own record, so it does not depend on Google Analytics and
 * is not lost to ad blockers (most of which block Google but not a website's own
 * address). It is deliberately thin on personal detail: no cookie is set for it,
 * the IP address is never stored, and "visitor" is a one-way hash of the address
 * and browser mixed with a salt that changes every day. That is enough to count
 * the same person once in a day and impossible to turn back into a person.
 */
export const pageViews = pgTable(
  "page_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Daily hash, not an identity: the same visitor gets a new one tomorrow.
    visitor: text("visitor").notNull(),
    path: text("path").notNull(),
    title: text("title"),
    // Where they came from: the tidy name ("Instagram", "Google"), the raw address,
    // and the campaign tags if the link carried any.
    source: text("source"),
    channel: text("channel").notNull().default("direct"),
    referrer: text("referrer"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    device: text("device").notNull().default("desktop"),
    country: text("country"),
    // How long the page was actually open, in seconds, sent when they leave.
    seconds: integer("seconds"),
    isEntry: boolean("is_entry").default(false).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("views_created_idx").on(t.createdAt),
    index("views_visitor_idx").on(t.visitor, t.createdAt),
    index("views_channel_idx").on(t.channel),
    index("views_path_idx").on(t.path),
  ],
);

export type PageView = typeof pageViews.$inferSelect;
export type User = typeof users.$inferSelect;
export type Webinar = typeof webinars.$inferSelect;
export type Course = typeof courses.$inferSelect;
export type Lesson = typeof lessons.$inferSelect;
export type QuoteRequest = typeof quoteRequests.$inferSelect;
export type EmailCampaign = typeof emailCampaigns.$inferSelect;
export type Payment = typeof payments.$inferSelect;
