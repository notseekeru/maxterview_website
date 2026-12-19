import { fetch, fetchrow, sql } from "../db.ts";
import { type ChatMessage, Dials, HIRING_DECISIONS, type Move } from "../lib/models.ts";
import { withSpan } from "../observability.ts";
import { generateFeedback, type LLMConfig, SYSTEM_CONFIG } from "./llm.ts";
import { terms } from "./offer.ts";
import { accuracy, grade } from "./rating.ts";

const COMPLETE_MAX_FEEDBACK_ATTEMPTS = 3;
const COMPLETE_FEEDBACK_BACKOFF_MS = 800;

type TurnRow = { id: string; role: string; content: string; move_class: string | null; comment: string | null };

function sleep(ms: number): Promise<void> {
    return new Promise((done) => setTimeout(done, ms));
}

export function feedbackCols() {
    return sql`f.id::text, f.interview_id::text, f.scores, f.verdict, f.tips, f.decision, f.certainty, f.accuracy, f.redos, f.created_at`;
}

export function feedbackPayload(row: Record<string, unknown>) {
    return { ...row, grade: grade(row.accuracy as number | null) };
}

export async function feedbackRow(interviewId: string): Promise<Record<string, unknown>> {
    const row = await fetchrow(sql`SELECT ${feedbackCols()} FROM feedback f JOIN interviews i ON i.id = f.interview_id WHERE f.interview_id = ${interviewId}`);
    if (row === undefined) throw new Error("feedback row missing after write");
    return feedbackPayload(row);
}

// `accuracy` is COALESCEd, not overwritten: it derives from the stored message classes, so a raw POST
// /feedback must not wipe a grade an earlier pass earned.
export async function upsertFeedback(interviewId: string, scores: Record<string, number>, verdict: string, tips: string[], decision: string | null = null, certainty: number | null = null, acc: number | null = null): Promise<void> {
    await fetchrow(sql`
        INSERT INTO feedback (interview_id, scores, verdict, tips, decision, certainty, accuracy)
        VALUES (${interviewId}, ${scores}, ${verdict}, ${tips}, ${decision}, ${certainty}, ${acc})
        ON CONFLICT (interview_id) DO UPDATE SET scores = EXCLUDED.scores, verdict = EXCLUDED.verdict, tips = EXCLUDED.tips, decision = EXCLUDED.decision, certainty = EXCLUDED.certainty, accuracy = COALESCE(EXCLUDED.accuracy, feedback.accuracy), created_at = now()
    `);
}

export async function syncOffer(interviewId: string): Promise<void> {
    const row = await fetchrow(sql`SELECT i.role, i.level, f.scores, f.accuracy, f.decision FROM interviews i JOIN feedback f ON f.interview_id = i.id WHERE i.id = ${interviewId} AND i.status = 'completed'`);
    if (row === undefined) return;
    if (!(HIRING_DECISIONS as readonly string[]).includes(row.decision)) {
        await fetchrow(sql`DELETE FROM offers WHERE interview_id = ${interviewId}`);
        return;
    }
    const priced = terms(row.role, row.level, (row.scores as Record<string, unknown> | null) ?? {}, row.accuracy as number | null);
    if (priced === null) return;
    await fetchrow(sql`
        INSERT INTO offers (interview_id, title, band, base_salary, signing_bonus, equity, performance, benefits)
        VALUES (${interviewId}, ${priced.title}, ${priced.band}, ${priced.base_salary}, ${priced.signing_bonus}, ${priced.equity}, ${priced.performance}, ${priced.benefits})
        ON CONFLICT (interview_id) DO UPDATE SET title = EXCLUDED.title, band = EXCLUDED.band, base_salary = EXCLUDED.base_salary, signing_bonus = EXCLUDED.signing_bonus, equity = EXCLUDED.equity, performance = EXCLUDED.performance, benefits = EXCLUDED.benefits, created_at = now()
    `);
}

export async function persistMoves(interviewId: string, candidateIds: string[], moves: Record<string, Move>): Promise<string[]> {
    const graded = Object.entries(moves).flatMap(([turn, move]) => (/^\d+$/.test(turn) && Number(turn) >= 1 && Number(turn) <= candidateIds.length ? [[Number(turn), move] as const] : []));
    if (graded.length === 0) return [];
    const classes: (string | null)[] = [];
    const comments: (string | null)[] = [];
    for (let turn = 1; turn <= candidateIds.length; turn += 1) {
        const found = graded.find(([n]) => n === turn);
        classes.push(found?.[1].cls ?? null);
        comments.push(found?.[1].comment ?? null);
    }
    await fetch(sql`
        UPDATE chat_turns SET move_class = u.move_class, comment = u.comment
        FROM unnest(${candidateIds}::text[], ${classes}::text[], ${comments}::text[]) AS u(id, move_class, comment)
        WHERE chat_turns.id = u.id::uuid AND chat_turns.interview_id = ${interviewId}
        RETURNING chat_turns.id
    `);
    return graded.map(([, move]) => move.cls);
}

export async function runFeedbackPipeline(interviewId: string, config: LLMConfig): Promise<Record<string, unknown> | null> {
    // The `, id` tiebreak keeps the order stable: llm numbers candidate turns off this exact list.
    const historyRows = (await fetch(sql`SELECT id::text, role, content, move_class, comment FROM chat_turns WHERE interview_id = ${interviewId} ORDER BY created_at, id`)) as TurnRow[];
    const history: ChatMessage[] = historyRows.map((row) => ({ role: row.role, content: row.content }));
    const row = await fetchrow(sql`
        SELECT company_size, cynicism, brutally_honest, human_mode, depth, level,
               (SELECT r.text FROM resumes r WHERE r.id = interviews.resume_id) AS resume_text
        FROM interviews WHERE id = ${interviewId}
    `);
    const dials =
        row === undefined
            ? null
            : Dials.parse({
                  company_size: row.company_size,
                  cynicism: row.cynicism,
                  brutally_honest: row.brutally_honest,
                  human_mode: row.human_mode,
                  depth: row.depth,
              });
    const summary = await generateFeedback(history, dials, config, {
        resume: (row?.resume_text as string | null) ?? "",
        level: (row?.level as string | null) ?? "any",
    });
    if (summary === null) return null;
    const candidateRows = historyRows.filter((row) => row.role === "user");
    const classes = await persistMoves(
        interviewId,
        candidateRows.map((row) => row.id),
        summary.moves,
    );
    const acc = accuracy(classes);
    // Accuracy averages what was STORED, not the model's payload: a turn the writer dropped must not
    // count towards the score it never earned.
    await upsertFeedback(interviewId, summary.scores, summary.verdict, summary.tips, summary.decision, summary.certainty, acc);
    await syncOffer(interviewId);
    return await feedbackRow(interviewId);
}

async function attemptFeedback(interviewId: string, config: LLMConfig): Promise<Record<string, unknown> | null> {
    return await withSpan("feedback.generate", {}, async (span) => {
        const row = await runFeedbackPipeline(interviewId, config);
        span.setAttribute("feedback.outcome", row === null ? "error" : "ok");
        return row;
    });
}

export async function generateAndPersistFeedback(interviewId: string): Promise<Record<string, unknown> | null> {
    return await attemptFeedback(interviewId, SYSTEM_CONFIG);
}

export async function autoGenerateAndPersistFeedback(interviewId: string): Promise<void> {
    for (let attempt = 0; attempt < COMPLETE_MAX_FEEDBACK_ATTEMPTS; attempt += 1) {
        if ((await attemptFeedback(interviewId, SYSTEM_CONFIG)) !== null) return;
        if (attempt < COMPLETE_MAX_FEEDBACK_ATTEMPTS - 1) await sleep(COMPLETE_FEEDBACK_BACKOFF_MS);
    }
}
