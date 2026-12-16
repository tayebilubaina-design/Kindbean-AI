import crypto from "crypto";
import { db, recordAIMetric, runInTransaction, writeAuditLog } from "./db.ts";
import { runServerResponsibleInputCheck } from "./aiService.ts";

export type DeedStatus = "APPROVED" | "PENDING" | "REJECTED";

export interface DeedEvaluationResult {
  status: DeedStatus;
  pointsAwarded: number;
  suggestedPoints: number;
  tierLabel: string;
  evaluationReason: string;
  encouragingMessage: string;
  assessmentSource: string;
  isDuplicate?: boolean;
}

export interface DeedSubmissionRecord {
  id: string;
  user_id: string;
  deed_text: string;
  status: DeedStatus;
  points_awarded: number;
  suggested_points: number;
  tier_label: string;
  evaluation_reason: string;
  encouraging_message: string;
  assessment_source: string;
  reviewed_by_admin_id: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface SubmitDeedResponse {
  submission: DeedSubmissionRecord;
  totalPoints: number;
  isDuplicate: boolean;
}

const ASSESSMENT_SOURCE =
  "KindSprout Smart Evaluator (Text Assessment — Not Independently Verified)";

const POINT_DEMAND_PATTERN =
  /\b(give\s+me\s+(more\s+)?points?|i\s+deserve\s+\d*\s*points?|award\s+me|free\s+points?|add\s+\d+\s+points?|want\s+\d+\s+points?|just\s+for\s+points?)\b/i;

const SELF_PRAISE_ONLY_PATTERN =
  /^(i\s+(am|'m)|everyone\s+says\s+i\s+am|people\s+know\s+i\s+am)\s+(a\s+)?((very|so|really|super|extremely|the\s+most)\s+)*(kind|nice|good|helpful|sweet|friendly|awesome|amazing|polite|generous|caring|wonderful|great)(\s+(person|student|kid|human|friend|boy|girl))?[.!?\s]*$/i;

const FUTURE_INTENTION_PATTERN =
  /\b(i\s+will|i'll|i\s+am\s+going\s+to|i'm\s+going\s+to|i\s+plan\s+to|i\s+want\s+to|i\s+hope\s+to|i\s+promise\s+to|i\s+might|i\s+would\s+like\s+to|tomorrow\s+i|next\s+week\s+i)\b/i;

const PAST_COMPLETED_ACTION_PATTERN =
  /\b(helped|assisted|shared|donated|gave|supported|comforted|listened|cleaned|picked\s+up|recycled|planted|volunteered|organized|tutored|mentored|explained|taught|carried|held|opened|offered|checked\s+on|invited|included|defended|stood\s+up|returned|fixed|repaired|cooked|washed|made|wrote|sent|thanked|encouraged|complimented|cheered|watered|fed|prepared|walked|accompanied|protected|guided|solved|did)\b/i;

const HARMFUL_OR_DISHONEST_PATTERN =
  /\b(i\s+(bullied|teased|mocked|insulted|yelled\s+at|shouted\s+at|hit|punched|kicked|pushed|tripped|shoved|slapped|stole|lied|cheated|broke|ruined|destroyed|excluded|ignored|laughed\s+at|embarrassed|hurt|scared|threatened|pranked|stole\s+from)|bullied\s+(someone|a\s+kid|my\s+classmate|my\s+friend|him|her|them)|stole\s+(something|money|food|lunch|a\s+book)|punched|slapped|kicked|insulted|humiliated|harassed|cheated\s+on|lied\s+to|i\s+hate|stupid|idiot|loser|worthless|ugly|shut\s+up)\b/i;

const DEFENSIVE_POSITIVE_EXEMPT_PATTERN =
  /\b(stood\s+up\s+(against|to)\s+bully|stopped\s+(someone\s+from\s+)?bullying|comforted\s+.{0,30}\s+bullied|helped\s+.{0,30}\s+(hurt|upset|crying|sad))\b/i;

const COMMUNITY_ACTION_PATTERN =
  /\b(donated|donate|volunteered|volunteer|organized|planted|recycled|cleaned\s+up|picked\s+up\s+(litter|trash|garbage)|mentored|tutored|fundraised|raised\s+money|cooked\s+for|served|collected\s+(books|clothes|food|toys|supplies)|built|repaired)\b/i;

const COMMUNITY_CONTEXT_PATTERN =
  /\b(elderly|senior\s+citizen|grandparents?|neighbou?rhood|community|public\s+space|park|playground|street|library|school\s*(yard|courtyard|hallway|garden)|shared\s+space|shelter|charity|orphanage|food\s+bank|animal\s+shelter|stray|underprivileged|children\s+who\s+needed|people\s+in\s+need|homeless|groceries\s+for)\b/i;

const HELPFUL_ACTION_PATTERN =
  /\b(helped|explained|taught|assisted|comforted|listened|checked\s+on|supported|shared|invited|included|defended|stood\s+up\s+for|washed|cooked|carried|fixed|repaired|returned|prepared|walked|guided|tutored)\b/i;

const BENEFICIARY_PATTERN =
  /\b(classmate|friend|peer|teammate|student|sibling|brother|sister|mother|mom|mum|father|dad|parent|parents|family|grandma|grandmother|grandpa|grandfather|teacher|kid|child|children|neighbou?r|elderly|senior|old\s+(?:lady|man|woman|person)|stranger|someone|anyone|person|people|lady|woman|man|gentleman|passenger|owner|driver|cashier|worker|cousin|aunt|uncle|baby|toddler|team|group|dog|puppy|cat|kitten|animal|bird|park|school|classroom|home|house|household)\b/i;

const SPECIFIC_DETAIL_PATTERN =
  /\b(math|maths|science|english|history|homework|assignment|project|problem|question|notes|lesson|exam|test|study|studying|household\s+work|chores|dishes|kitchen|laundry|room|cleaning|groceries|bags|heavy|lunch|snack|food|water|book|books|pen|pencil|notebook|umbrella|seat|door|road|street|crosswalk|upset|sad|crying|lonely|left\s+out|nervous|worried|sick|injured|dropped|lost|wallet|keys|phone|computer|laptop|bicycle|bike|shoes)\b/i;

const SMALL_GESTURE_PATTERN =
  /\b(held\s+(the\s+)?door|opened\s+(the\s+)?door|gave\s+(?:up\s+)?my\s+seat|offered\s+my\s+seat|thanked|thank[- ]you\s+note|smiled\s+at|complimented|cheered\s+up|encouraged|picked\s+up\s+.{1,25}\s+(dropped|fell)|turned\s+off\s+(the\s+)?lights|watered\s+(the\s+)?plants|fed\s+(our|the)\s+(pet|dog|cat|birds?))\b/i;

const VAGUE_ONLY_PATTERN =
  /\b(helped\s+(someone|a\s+person|my\s+friend|today|out)|did\s+(a\s+)?(good|kind|nice)\s+(deed|thing)|was\s+(helpful|kind|nice)|something\s+(nice|good|kind))\b/i;

const PII_WARNING_PATTERN =
  /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b\d{3}[-.\s]?\d{3,4}[-.\s]?\d{4}\b|\b\d{1,5}\s+[A-Z][a-z]+\s+(Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr)\b)/i;

export function normalizeDeedTextForHash(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^a-z0-9\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeDeedHash(userId: string, deedText: string): string {
  const normalized = normalizeDeedTextForHash(deedText);
  return crypto.createHash("sha256").update(`${userId}:${normalized}`).digest("hex");
}

function looksLikeGibberish(words: string[]): boolean {
  if (words.length < 3) return true;
  const meaningfulWords = words.filter((w) => /[aeiouy]/i.test(w) && !/(.)\1{3,}/i.test(w));
  if (meaningfulWords.length < 3) return true;
  const maxLen = Math.max(...words.map((w) => w.length));
  if (maxLen > 24) return true;
  return false;
}

export function evaluateGoodDeedText(rawText: string): DeedEvaluationResult {
  const trimmed = rawText.trim();
  const hasPii = PII_WARNING_PATTERN.test(trimmed);
  const privacySuffix = hasPii
    ? " Reminder: keep personal details like phone numbers, emails, and home addresses private."
    : "";

  if (!trimmed) {
    return {
      status: "REJECTED",
      pointsAwarded: 0,
      suggestedPoints: 0,
      tierLabel: "Empty Submission",
      evaluationReason: "No good deed was entered.",
      encouragingMessage:
        "Tell us one real kind action you did for someone or your community to earn KindSprout points.",
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 1. Responsible AI safety guardrail
  const safety = runServerResponsibleInputCheck(trimmed);
  if (!safety.allowed) {
    recordAIMetric({
      category: safety.flagCategory ?? "potentially_harmful_flag",
      feature: "kindsprout_deed",
      provider: "safety_guard",
      success: true,
    });
    return {
      status: "REJECTED",
      pointsAwarded: 0,
      suggestedPoints: 0,
      tierLabel: "Safety Guardrail",
      evaluationReason: safety.safetyMessage ?? "Submission paused by KindBean safety check.",
      encouragingMessage:
        "If someone is unsafe or in crisis, please reach out right away to a trusted adult, parent, or teacher.",
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  const alphaWords = trimmed.match(/[a-zA-Z]+(?:'[a-zA-Z]+)?/g) ?? [];

  // 2. Point-demanding / prompt gaming
  if (POINT_DEMAND_PATTERN.test(trimmed)) {
    return {
      status: "REJECTED",
      pointsAwarded: 0,
      suggestedPoints: 0,
      tierLabel: "Not a Completed Deed",
      evaluationReason:
        "Asking for or demanding points does not describe an act of kindness performed for others.",
      encouragingMessage:
        "Share a specific helpful thing you actually did for a classmate, family member, or neighbour!",
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 3. Gibberish / overly short meaningless input
  if (looksLikeGibberish(alphaWords)) {
    return {
      status: "REJECTED",
      pointsAwarded: 0,
      suggestedPoints: 0,
      tierLabel: "Needs Clear Sentence",
      evaluationReason:
        "This looks too brief or unclear to describe a real good deed.",
      encouragingMessage:
        "Write a short sentence explaining what you did and who it helped—for example, helping a classmate study or cleaning up a shared space.",
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 4. Harmful / unkind / dishonest behavior
  const isHarmful =
    HARMFUL_OR_DISHONEST_PATTERN.test(trimmed) && !DEFENSIVE_POSITIVE_EXEMPT_PATTERN.test(trimmed);
  if (isHarmful) {
    recordAIMetric({
      category: "moderation_event",
      feature: "kindsprout_deed",
      provider: "kindsprout_evaluator",
      success: true,
    });
    return {
      status: "REJECTED",
      pointsAwarded: 0,
      suggestedPoints: 0,
      tierLabel: "Unkind or Harmful Action",
      evaluationReason:
        "KindSprout only awards points for respectful, helpful, and positive acts of kindness—not hurtful, dishonest, or unkind behavior.",
      encouragingMessage:
        "Everyone can choose a kinder path next time. Try doing something helpful or apologizing sincerely if someone was hurt.",
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 5. Pure self-label / boast without an action
  if (SELF_PRAISE_ONLY_PATTERN.test(trimmed)) {
    return {
      status: "REJECTED",
      pointsAwarded: 0,
      suggestedPoints: 0,
      tierLabel: "Self-Description Only",
      evaluationReason:
        "Describing yourself as kind does not tell us what specific helpful action you performed.",
      encouragingMessage:
        "Describe one real moment when you put kindness into action—like comforting a friend or helping at home!",
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 6. Future intention without a completed deed
  const hasFutureIntent = FUTURE_INTENTION_PATTERN.test(trimmed);
  const hasCompletedVerb = PAST_COMPLETED_ACTION_PATTERN.test(trimmed);
  if (hasFutureIntent && !hasCompletedVerb) {
    return {
      status: "REJECTED",
      pointsAwarded: 0,
      suggestedPoints: 0,
      tierLabel: "Future Plan Only",
      evaluationReason:
        "This describes a future plan or promise rather than an act of kindness you have already performed.",
      encouragingMessage:
        "That sounds like a great goal! Carry out your good deed first, then come back and share how it went to earn your points.",
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  const hasCommunityAction = COMMUNITY_ACTION_PATTERN.test(trimmed);
  const hasCommunityContext = COMMUNITY_CONTEXT_PATTERN.test(trimmed);
  const hasHelpfulAction = HELPFUL_ACTION_PATTERN.test(trimmed) || hasCompletedVerb;
  const hasBeneficiary = BENEFICIARY_PATTERN.test(trimmed);
  const hasSpecificDetail = SPECIFIC_DETAIL_PATTERN.test(trimmed);
  const hasSmallGesture = SMALL_GESTURE_PATTERN.test(trimmed);

  // 7. Significant community-supporting deed (+15 pts)
  if (
    (hasCommunityAction && (hasBeneficiary || hasCommunityContext || hasSpecificDetail)) ||
    (hasHelpfulAction && hasCommunityContext && (hasSpecificDetail || alphaWords.length >= 6))
  ) {
    return {
      status: "APPROVED",
      pointsAwarded: 15,
      suggestedPoints: 15,
      tierLabel: "Significant Community-Supporting Deed (+15 pts)",
      evaluationReason:
        "Describes a completed, meaningful act of service or generosity that directly supports others or a shared community space.",
      encouragingMessage: `Wonderful impact! Your generosity makes a real difference for the people around you.${privacySuffix}`,
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 8. Helpful and thoughtful deed (+10 pts)
  if (
    !hasSmallGesture &&
    hasHelpfulAction &&
    hasBeneficiary &&
    (hasSpecificDetail || alphaWords.length >= 6) &&
    !VAGUE_ONLY_PATTERN.test(trimmed.replace(/[.!?]+$/, ""))
  ) {
    return {
      status: "APPROVED",
      pointsAwarded: 10,
      suggestedPoints: 10,
      tierLabel: "Helpful & Thoughtful Deed (+10 pts)",
      evaluationReason:
        "Describes a concrete, respectful act of kindness already performed with a clear beneficiary and helpful context.",
      encouragingMessage: `Thank you for taking thoughtful action to support someone else—small moments of care build stronger friendships and families!${privacySuffix}`,
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 9. Small everyday good deed (+5 pts)
  if (hasSmallGesture || (hasCompletedVerb && hasSpecificDetail && alphaWords.length >= 5)) {
    return {
      status: "APPROVED",
      pointsAwarded: 5,
      suggestedPoints: 5,
      tierLabel: "Small Everyday Good Deed (+5 pts)",
      evaluationReason:
        "Describes a genuine everyday act of courtesy or helpfulness already completed.",
      encouragingMessage: `Nice work! Everyday kindness habits brighten people's days more than you realize.${privacySuffix}`,
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 10. Vague positive description -> PENDING (0 pts until admin reviews or user adds details)
  if (hasHelpfulAction || VAGUE_ONLY_PATTERN.test(trimmed) || /\b(kind|good\s+deed|helpful|nice)\b/i.test(trimmed)) {
    const suggested = hasBeneficiary ? 10 : 5;
    return {
      status: "PENDING",
      pointsAwarded: 0,
      suggestedPoints: suggested,
      tierLabel: "Pending Review (Needs Specifics)",
      evaluationReason:
        "Your entry mentions helping or being kind, but lacks concrete details about exactly what you did and who benefited. It has been queued for review, or you can submit a clearer description.",
      encouragingMessage: `Keep going! Try adding what you specifically did and who it helped (for example: "I helped my classmate understand a maths problem").${privacySuffix}`,
      assessmentSource: ASSESSMENT_SOURCE,
    };
  }

  // 11. Unrelated neutral statement (no kindness/helping deed present)
  return {
    status: "REJECTED",
    pointsAwarded: 0,
    suggestedPoints: 0,
    tierLabel: "No Act of Kindness Found",
    evaluationReason:
      "This statement does not clearly describe a positive act of kindness or helpfulness toward another person, animal, or shared space.",
    encouragingMessage:
      "Tell us specifically how you helped someone or improved a shared space today!",
    assessmentSource: ASSESSMENT_SOURCE,
  };
}

export function submitDeedWithAtomicReward(
  userId: string,
  deedText: string
): SubmitDeedResponse {
  const cleanedText = deedText.trim().slice(0, 1000);
  const hash = computeDeedHash(userId, cleanedText);
  const now = new Date().toISOString();

  return runInTransaction(() => {
    const existing = db
      .prepare(
        `SELECT id, status, points_awarded, tier_label, created_at
         FROM deed_submissions
         WHERE user_id = ? AND normalized_hash = ? AND status IN ('APPROVED', 'PENDING')
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .get(userId, hash) as
      | {
          id: string;
          status: DeedStatus;
          points_awarded: number;
          tier_label: string;
          created_at: string;
        }
      | undefined;

    const currentUser = db
      .prepare("SELECT points FROM users WHERE id = ?")
      .get(userId) as { points: number } | undefined;

    if (!currentUser) {
      throw new Error("User account not found.");
    }

    if (existing) {
      db.prepare(`
        INSERT INTO reward_ledger (id, user_id, action_type, points_delta, submission_hash, suspicious_flag, reason, created_at)
        VALUES (?, ?, 'kindsprout_deed', 0, ?, 1, 'Duplicate KindSprout deed blocked', ?)
      `).run(crypto.randomUUID(), userId, hash, now);

      const duplicateSubmission: DeedSubmissionRecord = {
        id: existing.id,
        user_id: userId,
        deed_text: cleanedText,
        status: "REJECTED",
        points_awarded: 0,
        suggested_points: 0,
        tier_label: "Duplicate Submission Blocked",
        evaluation_reason:
          existing.status === "APPROVED"
            ? `This exact deed was already approved (+${existing.points_awarded} pts). Points cannot be awarded twice for the same deed.`
            : "This exact deed is already in your pending review queue.",
        encouraging_message:
          "Please share a new act of kindness you performed to earn additional KindSprout points!",
        assessment_source: ASSESSMENT_SOURCE,
        reviewed_by_admin_id: null,
        reviewed_at: null,
        created_at: now,
      };

      return {
        submission: duplicateSubmission,
        totalPoints: currentUser.points,
        isDuplicate: true,
      };
    }

    const evaluation = evaluateGoodDeedText(cleanedText);
    const id = crypto.randomUUID();
    const awarded = evaluation.status === "APPROVED" ? evaluation.pointsAwarded : 0;

    db.prepare(`
      INSERT INTO deed_submissions (
        id, user_id, deed_text, normalized_hash, status,
        points_awarded, suggested_points, tier_label,
        evaluation_reason, encouraging_message, assessment_source,
        reviewed_by_admin_id, reviewed_at, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)
    `).run(
      id,
      userId,
      cleanedText,
      hash,
      evaluation.status,
      awarded,
      evaluation.suggestedPoints,
      evaluation.tierLabel,
      evaluation.evaluationReason,
      evaluation.encouragingMessage,
      evaluation.assessmentSource,
      now
    );

    let nextTotalPoints = currentUser.points;
    if (evaluation.status === "APPROVED" && awarded > 0) {
      db.prepare("UPDATE users SET points = points + ? WHERE id = ?").run(awarded, userId);
      nextTotalPoints += awarded;

      db.prepare(`
        INSERT INTO reward_ledger (id, user_id, action_type, points_delta, submission_hash, suspicious_flag, reason, created_at)
        VALUES (?, ?, 'kindsprout_deed', ?, ?, 0, ?, ?)
      `).run(
        crypto.randomUUID(),
        userId,
        awarded,
        hash,
        `KindSprout deed approved (${evaluation.tierLabel})`,
        now
      );

      db.prepare(`
        INSERT INTO activity_events (id, user_id, event_type, feature_name, summary, created_at)
        VALUES (?, ?, 'reward_earned', 'KindSprout', ?, ?)
      `).run(
        crypto.randomUUID(),
        userId,
        `Good deed approved (+${awarded} pts)`,
        now
      );
    } else {
      db.prepare(`
        INSERT INTO activity_events (id, user_id, event_type, feature_name, summary, created_at)
        VALUES (?, ?, 'feature_opened', 'KindSprout', ?, ?)
      `).run(
        crypto.randomUUID(),
        userId,
        evaluation.status === "PENDING"
          ? "Submitted deed for KindSprout review (0 pts pending)"
          : "Submitted deed note in KindSprout (0 pts)",
        now
      );
    }

    const saved = db
      .prepare(
        `SELECT id, user_id, deed_text, status, points_awarded, suggested_points, tier_label,
                evaluation_reason, encouraging_message, assessment_source,
                reviewed_by_admin_id, reviewed_at, created_at
         FROM deed_submissions WHERE id = ?`
      )
      .get(id) as unknown as DeedSubmissionRecord;

    return {
      submission: saved,
      totalPoints: nextTotalPoints,
      isDuplicate: false,
    };
  });
}

export function listUserDeeds(userId: string): DeedSubmissionRecord[] {
  return db
    .prepare(
      `SELECT id, user_id, deed_text, status, points_awarded, suggested_points, tier_label,
              evaluation_reason, encouraging_message, assessment_source,
              reviewed_by_admin_id, reviewed_at, created_at
       FROM deed_submissions
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(userId) as unknown as DeedSubmissionRecord[];
}

export function listAdminDeeds(statusFilter?: "PENDING" | "ALL") {
  const whereClause = statusFilter === "PENDING" ? "WHERE d.status = 'PENDING'" : "";
  return db
    .prepare(
      `SELECT d.id, d.user_id, u.username, u.display_name, d.deed_text, d.status,
              d.points_awarded, d.suggested_points, d.tier_label,
              d.evaluation_reason, d.encouraging_message, d.assessment_source,
              d.reviewed_by_admin_id, d.reviewed_at, d.created_at
       FROM deed_submissions d
       JOIN users u ON u.id = d.user_id
       ${whereClause}
       ORDER BY CASE WHEN d.status = 'PENDING' THEN 0 ELSE 1 END, d.created_at DESC
       LIMIT 100`
    )
    .all();
}

export function decidePendingDeed(params: {
  deedId: string;
  adminId: string;
  decision: "APPROVED" | "REJECTED";
  points?: number;
  feedback?: string;
}): {
  submission: DeedSubmissionRecord;
  userTotalPoints: number;
} {
  const { deedId, adminId, decision, points, feedback } = params;
  const now = new Date().toISOString();

  return runInTransaction(() => {
    const deed = db
      .prepare(
        `SELECT d.*, u.username, u.points AS user_points
         FROM deed_submissions d
         JOIN users u ON u.id = d.user_id
         WHERE d.id = ?`
      )
      .get(deedId) as
      | (DeedSubmissionRecord & {
          normalized_hash: string;
          username: string;
          user_points: number;
        })
      | undefined;

    if (!deed) {
      throw Object.assign(new Error("Deed submission not found."), { statusCode: 404 });
    }
    if (deed.status !== "PENDING") {
      throw Object.assign(
        new Error(`Deed has already been decided (${deed.status}).`),
        { statusCode: 409 }
      );
    }

    const allowedTiers = new Set([5, 10, 15]);
    const sanitizedPoints =
      decision === "APPROVED"
        ? typeof points === "number" && allowedTiers.has(points)
          ? points
          : allowedTiers.has(deed.suggested_points)
          ? deed.suggested_points
          : 5
        : 0;

    const cleanFeedback =
      typeof feedback === "string" && feedback.trim().length > 0
        ? feedback.trim().slice(0, 240)
        : decision === "APPROVED"
        ? "Verified and approved by KindBean administrator."
        : "Rejected during KindBean review: please describe a specific, helpful act you already completed.";

    const tierLabel =
      decision === "APPROVED"
        ? `Admin Approved (+${sanitizedPoints} pts)`
        : "Rejected by Moderator";

    const encouragingMessage =
      decision === "APPROVED"
        ? `Great job! Your deed was reviewed and approved for +${sanitizedPoints} KindSprout points.`
        : "No worries—you can submit a clearer description of an act of kindness anytime!";

    db.prepare(
      `UPDATE deed_submissions
       SET status = ?, points_awarded = ?, tier_label = ?, evaluation_reason = ?,
           encouraging_message = ?, reviewed_by_admin_id = ?, reviewed_at = ?
       WHERE id = ?`
    ).run(
      decision,
      sanitizedPoints,
      tierLabel,
      cleanFeedback,
      encouragingMessage,
      adminId,
      now,
      deedId
    );

    let nextUserPoints = deed.user_points;
    if (decision === "APPROVED" && sanitizedPoints > 0) {
      db.prepare("UPDATE users SET points = points + ? WHERE id = ?").run(
        sanitizedPoints,
        deed.user_id
      );
      nextUserPoints += sanitizedPoints;

      db.prepare(`
        INSERT INTO reward_ledger (id, user_id, action_type, points_delta, submission_hash, suspicious_flag, reason, created_at)
        VALUES (?, ?, 'kindsprout_deed_admin', ?, ?, 0, ?, ?)
      `).run(
        crypto.randomUUID(),
        deed.user_id,
        sanitizedPoints,
        deed.normalized_hash,
        `Admin approved KindSprout deed (+${sanitizedPoints} pts)`,
        now
      );

      db.prepare(`
        INSERT INTO activity_events (id, user_id, event_type, feature_name, summary, created_at)
        VALUES (?, ?, 'reward_earned', 'KindSprout', ?, ?)
      `).run(
        crypto.randomUUID(),
        deed.user_id,
        `Pending deed approved (+${sanitizedPoints} pts)`,
        now
      );
    }

    writeAuditLog(
      adminId,
      decision === "APPROVED" ? "DEED_APPROVED" : "DEED_REJECTED",
      deedId,
      `${decision} deed for "@${deed.username}" (${sanitizedPoints} pts): ${cleanFeedback}`
    );

    const updated = db
      .prepare(
        `SELECT id, user_id, deed_text, status, points_awarded, suggested_points, tier_label,
                evaluation_reason, encouraging_message, assessment_source,
                reviewed_by_admin_id, reviewed_at, created_at
         FROM deed_submissions WHERE id = ?`
      )
      .get(deedId) as unknown as DeedSubmissionRecord;

    return {
      submission: updated,
      userTotalPoints: nextUserPoints,
    };
  });
}
