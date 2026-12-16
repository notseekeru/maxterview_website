import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HighlightedTextarea } from "@/components/HighlightedTextarea";
import { Page } from "@/components/PagePrimitives";
import { ResumeReviewView } from "@/components/ResumeReviewView";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StateNote } from "@/components/ui/state";
import { apiDetail, createResume, deleteResume, extractResume, httpStatus, type ResumeSummary, retryRewrite, reviewResume, updateResume } from "@/lib/api";
import { queryKeys, resumeQueryOptions, resumeReviewQueryOptions, resumesQueryOptions, usageQueryOptions } from "@/lib/queries";
import { replaceLine } from "@/lib/resumeText";
import { cn } from "@/lib/utils";

interface Draft {
    id: string | null;
    name: string;
    text: string;
}

const EMPTY_DRAFT: Draft = { id: null, name: "", text: "" };
const RESUME_REQUIRED = "A resume needs a name and some text.";

// A burst of typing is one undo step, a pause starts the next one. Cap the stack so a long session
// cannot grow it without bound.
const BURST_MS = 700;
const MAX_UNDO = 30;

interface UndoStep {
    text: string;
    source?: string;
}

export function ResumePage() {
    const queryClient = useQueryClient();
    const resumesQuery = useQuery(resumesQueryOptions);
    const { data: usage } = useQuery(usageQueryOptions);
    const rows = resumesQuery.data ?? [];
    const limit = usage?.resume_limit ?? null;
    const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldError, setFieldError] = useState<"name" | "text" | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [capped, setCapped] = useState(false);
    const [dropping, setDropping] = useState(false);
    const [pasting, setPasting] = useState(false);
    const [importing, setImporting] = useState(false);
    const [restore, setRestore] = useState<Draft | null>(null);
    const [reviewError, setReviewError] = useState<string | null>(null);
    const [reviewing, setReviewing] = useState(false);
    const [past, setPast] = useState<UndoStep[]>([]);
    const [future, setFuture] = useState<UndoStep[]>([]);
    const [finished, setFinished] = useState<Set<string>>(new Set());
    const [focusLine, setFocusLine] = useState<{ quote: string; n: number } | null>(null);
    const [hover, setHover] = useState<{ source: string; rewrite: string } | null>(null);
    const burst = useRef(0);
    const bootstrapped = useRef(false);
    const previousDraftId = useRef(draft.id);
    const editing = draft.id !== null || pasting;
    const showDrop = !editing && importing;
    const reviewQuery = useQuery({ ...resumeReviewQueryOptions(draft.id ?? ""), enabled: draft.id !== null });
    const review = draft.id ? (reviewQuery.data ?? null) : null;

    const saveMutation = useMutation({
        mutationFn: (input: { id: string | null; name: string; text: string }) => (input.id ? updateResume(input.id, { name: input.name, text: input.text }) : createResume({ name: input.name, text: input.text })),
        onSuccess: async (saved) => {
            queryClient.setQueryData(queryKeys.resume(saved.id), saved);
            queryClient.setQueryData<ResumeSummary[]>(queryKeys.resumes, (list) => {
                const current = list ?? [];
                return current.some((r) => r.id === saved.id) ? current.map((r) => (r.id === saved.id ? saved : r)) : [saved, ...current];
            });
            await queryClient.invalidateQueries({ queryKey: queryKeys.resumeReview(saved.id) });
        },
    });
    const deleteMutation = useMutation({
        mutationFn: deleteResume,
        onSuccess: (_data, id) => {
            queryClient.setQueryData<ResumeSummary[]>(queryKeys.resumes, (list) => (list ?? []).filter((r) => r.id !== id));
            queryClient.removeQueries({ queryKey: queryKeys.resume(id) });
            queryClient.removeQueries({ queryKey: queryKeys.resumeReview(id) });
        },
    });
    const reviewMutation = useMutation({
        mutationFn: reviewResume,
        onSuccess: async (reviewResult, id) => {
            queryClient.setQueryData(queryKeys.resumeReview(id), reviewResult);
            await queryClient.invalidateQueries({ queryKey: queryKeys.usage });
        },
    });
    const rewriteMutation = useMutation({
        mutationFn: ({ id, source }: { id: string; source: string }) => retryRewrite(id, source),
        onSuccess: async (reviewResult, { id }) => {
            queryClient.setQueryData(queryKeys.resumeReview(id), reviewResult);
            await queryClient.invalidateQueries({ queryKey: queryKeys.usage });
        },
    });
    const extractMutation = useMutation({ mutationFn: extractResume });

    useEffect(() => {
        if (pasting) document.getElementById("resume-text")?.focus();
    }, [pasting]);

    useEffect(() => {
        const swallow = (e: DragEvent) => e.preventDefault();
        document.addEventListener("drop", swallow);
        return () => document.removeEventListener("drop", swallow);
    }, []);

    const resetHistory = useCallback(() => {
        setPast([]);
        setFuture([]);
    }, []);

    const load = useCallback(async () => {
        const first = resumesQuery.data?.[0];
        if (!first) return;
        try {
            const full = await queryClient.query({ ...resumeQueryOptions(first.id), staleTime: 0 });
            setDraft({ id: full.id, name: full.name, text: full.text });
            resetHistory();
        } catch {
            bootstrapped.current = false;
            setError("Could not load your resumes.");
        }
    }, [queryClient, resetHistory, resumesQuery.data]);

    useEffect(() => {
        if (bootstrapped.current) return;
        if (resumesQuery.data?.[0]) {
            bootstrapped.current = true;
            void load();
        } else if (resumesQuery.isSuccess) {
            bootstrapped.current = true;
        }
    }, [load, resumesQuery.data, resumesQuery.isSuccess]);

    useEffect(() => {
        if (resumesQuery.isError) setError("Could not load your resumes.");
    }, [resumesQuery.isError]);

    // Keyed on the id alone: a save rewrites the stored text and the server retires the review on its
    // own, so the refetch after save is what keeps an edited resume from showing the old advice.
    useEffect(() => {
        if (previousDraftId.current === draft.id) return;
        previousDraftId.current = draft.id;
        setReviewError(null);
        setFinished(new Set());
        setFieldError(null);
    }, [draft.id]);

    async function reviewCurrent() {
        if (!draft.id) return;
        setReviewing(true);
        setReviewError(null);
        setFinished(new Set());
        try {
            await reviewMutation.mutateAsync(draft.id);
        } catch (e) {
            setReviewError(apiDetail(e, "Could not review this resume."));
        } finally {
            setReviewing(false);
        }
    }

    // Apply rewrites into the editor, not the database: the candidate decides what lands, and a save is
    // still a save. Dismissing or applying drops the row, which the review view owns.
    // The row only goes when the quote was actually found: a review can be older than the text it is
    // offered against, and a row that vanishes without changing a line reads as a silent failure.
    function applyRewrite(source: string, rewrite: string) {
        const next = replaceLine(draft.text, source, rewrite);
        if (next === null) return false;
        remember(source);
        burst.current = 0;
        setHover(null);
        setDraft((d) => ({ ...d, text: next }));
        return true;
    }

    function remember(source?: string) {
        setPast((list) => [...list.slice(-(MAX_UNDO - 1)), { text: draft.text, source }]);
        setFuture([]);
    }

    function editText(text: string) {
        const now = Date.now();
        if (now - burst.current > BURST_MS) remember();
        burst.current = now;
        setFieldError(null);
        setDraft((d) => ({ ...d, text }));
    }

    // Native undo dies when React rewrites a textarea's value, which is exactly what an applied rewrite
    // does, so the stack covers both the edits the app made and the typing it replaced. Undo and redo are
    // one stack with a cursor: a new edit throws the redo side away.
    function undo() {
        const last = past[past.length - 1];
        if (!last) return;
        setPast((list) => list.slice(0, -1));
        setFuture((list) => [...list.slice(-(MAX_UNDO - 1)), { text: draft.text, source: last.source }]);
        burst.current = 0;
        setHover(null);
        setDraft((d) => ({ ...d, text: last.text }));
        if (last.source) finish(last.source, false);
    }

    function redo() {
        const next = future[future.length - 1];
        if (!next) return;
        setFuture((list) => list.slice(0, -1));
        setPast((list) => [...list.slice(-(MAX_UNDO - 1)), { text: draft.text, source: next.source }]);
        burst.current = 0;
        setHover(null);
        setDraft((d) => ({ ...d, text: next.text }));
        if (next.source) finish(next.source, true);
    }

    function finish(source: string, done: boolean) {
        setFinished((set) => {
            if (set.has(source) === done) return set;
            const next = new Set(set);
            if (done) next.add(source);
            else next.delete(source);
            return next;
        });
    }

    // Ctrl/Cmd+Z and +Shift are the two keys every editor answers; the name field keeps the browser's own
    // undo, which is what a one-line input expects.
    useEffect(() => {
        function key(event: KeyboardEvent) {
            if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
            if ((event.target as HTMLElement | null)?.id === "resume-name" || !editing) return;
            event.preventDefault();
            if (event.shiftKey) redo();
            else undo();
        }
        window.addEventListener("keydown", key);
        return () => window.removeEventListener("keydown", key);
    });

    async function retryEdit(source: string) {
        if (!draft.id) return;
        setReviewError(null);
        try {
            await rewriteMutation.mutateAsync({ id: draft.id, source });
        } catch (e) {
            setReviewError(apiDetail(e, "Could not retry that edit."));
        }
    }

    const suggestions = useMemo(() => (review?.rewrites ?? []).filter((line) => !finished.has(line.source)).map(({ source, rewrite }) => ({ source, rewrite })), [review, finished]);

    function fail(e: unknown, fallback: string) {
        setError(apiDetail(e, fallback));
        setCapped(httpStatus(e) === 402);
    }

    function pick(file: File | undefined) {
        if (!file || busy) return;
        if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
            setError("That isn't a PDF. Drop a PDF, or paste it instead.");
            setNotice(null);
            setCapped(false);
            return;
        }
        void importPdf(file);
    }

    async function importPdf(file: File) {
        setBusy(true);
        setError(null);
        setFieldError(null);
        setCapped(false);
        setNotice(null);
        try {
            const got = await extractMutation.mutateAsync(file);
            setDraft({ id: null, name: file.name.replace(/\.pdf$/i, "").slice(0, 80), text: got.text });
            resetHistory();
            setPasting(true);
            setImporting(false);
            setRestore(null);
            setNotice(got.truncated ? `Read the first ${got.pages} pages. Check the text and fix anything missing. Not saved yet.` : "Read the PDF. Check the text, then Save. Not saved yet.");
        } catch (e) {
            fail(e, "Could not import that PDF.");
        } finally {
            setBusy(false);
        }
    }

    async function save() {
        const name = draft.name.trim();
        if (!name) {
            setError(null);
            setFieldError("name");
            document.getElementById("resume-name")?.focus();
            return;
        }
        if (!draft.text.trim()) {
            setError(null);
            setFieldError("text");
            document.getElementById("resume-text")?.focus();
            return;
        }
        setFieldError(null);
        setBusy(true);
        setError(null);
        setCapped(false);
        try {
            const saved = await saveMutation.mutateAsync({ id: draft.id, name, text: draft.text });
            setDraft({ id: saved.id, name: saved.name, text: saved.text });
            setPasting(false);
            setImporting(false);
            setRestore(null);
            setNotice("Saved.");
            setReviewError(null);
            setFinished(new Set());
        } catch (e) {
            fail(e, "Could not save this resume.");
        } finally {
            setBusy(false);
        }
    }

    async function open(id: string) {
        setError(null);
        setFieldError(null);
        setNotice(null);
        setCapped(false);
        setImporting(false);
        setPasting(false);
        if (draft.id === id) return;
        try {
            const full = await queryClient.query({ ...resumeQueryOptions(id), staleTime: 0 });
            setDraft({ id: full.id, name: full.name, text: full.text });
            resetHistory();
            setRestore(null);
        } catch (e) {
            fail(e, "Could not open that resume.");
        }
    }

    function startNew() {
        setRestore(draft);
        setDraft(EMPTY_DRAFT);
        resetHistory();
        setPasting(false);
        setImporting(true);
        setDropping(false);
        setError(null);
        setFieldError(null);
        setNotice(null);
    }

    // The drop zone's second door. The draft the user came from stays in `restore`, so a Cancel on the
    // blank card returns to it, unsaved text included. This used to be reachable only when no resume
    // existed yet: with one, the drop zone's only exit was Cancel and a new resume had to be a PDF.
    function pasteInstead() {
        setDraft(EMPTY_DRAFT);
        resetHistory();
        setPasting(true);
        setImporting(false);
        setError(null);
        setFieldError(null);
        setNotice(null);
    }

    function cancelNew() {
        setImporting(false);
        setDraft(restore ?? EMPTY_DRAFT);
        resetHistory();
        setPasting(false);
        setRestore(null);
        setError(null);
        setFieldError(null);
    }

    // The draft card's Cancel/Discard. Unsaved text (an extraction, or a hand edit) is work the
    // candidate cannot get back, so it asks first; a clean card just closes.
    function discardDraft() {
        if (dirty && !confirm("Discard these unsaved changes?")) return;
        if (!restore && draft.id === null) {
            setPasting(false);
            setDraft(EMPTY_DRAFT);
            setNotice(null);
            return;
        }
        cancelNew();
    }

    async function remove() {
        if (!draft.id || !confirm(`Delete "${draft.name}"? Interviews already created keep their transcript.`)) return;
        setBusy(true);
        setError(null);
        try {
            await deleteMutation.mutateAsync(draft.id);
            // The list lives inside the editor card, so a delete has to open what is left or the card
            // (and with it the only way back to another resume) disappears with the last row.
            const rest = rows.filter((r) => r.id !== draft.id);
            setDraft(EMPTY_DRAFT);
            resetHistory();
            setPasting(false);
            setImporting(false);
            setRestore(null);
            setNotice(null);
            if (rest.length) await open(rest[0].id);
        } catch (e) {
            fail(e, "Could not delete that resume.");
        } finally {
            setBusy(false);
        }
    }

    const atCap = limit !== null && rows.length >= limit;
    const active = rows.find((r) => r.id === draft.id);
    const dirty = draft.id === null ? !!draft.name.trim() || !!draft.text.trim() : !!active && (active.name !== draft.name || active.chars !== draft.text.length);

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    return (
        <Page title="Resume" wide>
            <div className="space-y-4">
                {(!editing || showDrop) && (
                    <section
                        aria-label="Resume PDF upload"
                        onDragOver={(e) => {
                            e.preventDefault();
                            setDropping(true);
                        }}
                        onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
                        }}
                        onDrop={(e) => {
                            e.preventDefault();
                            setDropping(false);
                            pick(e.dataTransfer.files?.[0]);
                        }}
                        className={cn(
                            "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 text-center transition-colors focus-within:ring-1 focus-within:ring-ring",
                            editing || importing ? "min-h-[12rem]" : "min-h-[calc(100dvh-10.5rem)] lg:min-h-[calc(100dvh-6.5rem)]",
                            busy ? "opacity-60" : "",
                            dropping ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent",
                        )}
                    >
                        <label htmlFor="resume-file" className={cn("flex flex-col items-center justify-center gap-3", busy ? "cursor-default" : "cursor-pointer")}>
                            <span className="text-base">{dropping ? "Drop it" : busy ? "Reading the PDF…" : "Drop a PDF here, or click to browse"}</span>
                            <input
                                id="resume-file"
                                name="resume"
                                type="file"
                                accept="application/pdf,.pdf"
                                disabled={busy}
                                className="sr-only"
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = "";
                                    pick(file);
                                }}
                            />
                        </label>
                        {/* Disabled while a PDF is being read: the extraction lands last and would overwrite whatever was typed here. */}
                        <div className="flex items-center gap-3">
                            <button type="button" onClick={pasteInstead} disabled={busy} className="text-xs underline underline-offset-2 hover:text-foreground disabled:opacity-50">
                                Paste resume instead
                            </button>
                            {restore && (
                                <button type="button" onClick={() => discardDraft()} disabled={busy} className="text-xs underline underline-offset-2 hover:text-foreground disabled:opacity-50">
                                    Cancel
                                </button>
                            )}
                        </div>
                    </section>
                )}

                {(error || notice || capped) && (
                    <div className="space-y-1">
                        {error && <StateNote tone="danger">{error}</StateNote>}
                        {notice && !error && (
                            <div role="status" aria-live="polite">
                                <StateNote>{notice}</StateNote>
                            </div>
                        )}
                        {capped && (
                            <a href="/settings/billing" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
                                See plans
                            </a>
                        )}
                    </div>
                )}

                {editing && (
                    // AI HERE: paired panels fit the viewport and scroll inside, so the resume and the review
                    // stay readable side by side. The ceiling is the hard-coded header height in the calc: if
                    // the stack above the grid changes, this offset is wrong. Upgrade path is a measured offset.
                    <div className={cn("grid gap-4", draft.id && !importing && "xl:h-[calc(100dvh-10rem)]", draft.id && !importing && "xl:grid-cols-2")}>
                        <Card className="flex min-h-0 flex-col">
                            <CardHeader className="flex-row items-baseline justify-between space-y-0">
                                <CardTitle>{draft.id ? "Resume" : "New resume"}</CardTitle>
                                {dirty && <span className="text-xs text-muted-foreground">{draft.id ? "Unsaved changes" : "Not saved"}</span>}
                            </CardHeader>
                            <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
                                {rows.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {rows.map((r) => (
                                            <button
                                                key={r.id}
                                                type="button"
                                                aria-pressed={draft.id === r.id}
                                                onClick={() => void open(r.id)}
                                                className={cn("inline-flex max-w-[14rem] items-center rounded-full border px-3 py-1 text-xs transition-colors", draft.id === r.id ? "border-primary bg-primary/10 font-medium text-primary" : "border-input text-muted-foreground hover:bg-accent")}
                                            >
                                                <span className="min-w-0 truncate">{r.name}</span>
                                                <span className="ml-1.5 shrink-0 text-[10px] text-muted-foreground">{r.chars.toLocaleString()} chars</span>
                                            </button>
                                        ))}
                                        {draft.id && !atCap && (
                                            <button type="button" onClick={startNew} className="rounded-full border border-dashed border-input px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent">
                                                + New
                                            </button>
                                        )}
                                    </div>
                                )}
                                <div className="space-y-1.5">
                                    <label htmlFor="resume-name" className="text-sm font-medium leading-none">
                                        Name
                                    </label>
                                    <Input
                                        id="resume-name"
                                        name="resume-name"
                                        autoComplete="off"
                                        value={draft.name}
                                        maxLength={80}
                                        placeholder="Title"
                                        onChange={(e) => {
                                            setFieldError(null);
                                            setDraft((d) => ({ ...d, name: e.target.value }));
                                        }}
                                    />
                                    {fieldError === "name" && (
                                        <p role="alert" className="text-xs text-destructive">
                                            {RESUME_REQUIRED}
                                        </p>
                                    )}
                                </div>
                                <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                                    <div className="flex items-baseline justify-between gap-2">
                                        <label htmlFor="resume-text" className="text-sm font-medium leading-none">
                                            Resume text
                                        </label>
                                    </div>
                                    <HighlightedTextarea id="resume-text" value={draft.text} onChange={editText} focus={focusLine} ghost={hover ? { quote: hover.source, rewrite: hover.rewrite } : null} suggestions={suggestions} lines={review?.lines ?? []} placeholder="Paste your resume here…" />
                                    {fieldError === "text" && (
                                        <p role="alert" className="text-xs text-destructive">
                                            {RESUME_REQUIRED}
                                        </p>
                                    )}
                                </div>
                            </CardContent>
                            <div className="flex items-center gap-2 px-6 pb-6">
                                <Button disabled={busy || !dirty} onClick={() => void save()}>
                                    {busy ? "Saving…" : draft.id ? "Save" : "Save resume"}
                                </Button>
                                <Button variant="ghost" disabled={busy || past.length === 0} onClick={undo}>
                                    Undo
                                </Button>
                                <Button variant="ghost" disabled={busy || future.length === 0} onClick={redo}>
                                    Redo
                                </Button>
                                {draft.id ? (
                                    <Button variant="ghost" disabled={busy} onClick={() => void remove()}>
                                        Delete
                                    </Button>
                                ) : (
                                    <Button variant="ghost" disabled={busy} onClick={discardDraft}>
                                        {dirty ? "Discard" : "Cancel"}
                                    </Button>
                                )}
                            </div>
                        </Card>

                        {/* Saved text only: the review reads the row, so unsaved edits cannot be what it looks at. A new review is a new key: that is what drops the focused band and the all-levels toggle. */}
                        {draft.id && !importing && (
                            <ResumeReviewView
                                key={review?.created_at ?? "none"}
                                review={review}
                                busy={reviewing}
                                error={reviewError}
                                disabled={busy || dirty}
                                onReview={() => void reviewCurrent()}
                                onApply={applyRewrite}
                                onRetry={retryEdit}
                                onFocusLine={(quote) => setFocusLine((current) => ({ quote, n: (current?.n ?? 0) + 1 }))}
                                onHover={setHover}
                                finished={finished}
                                onFinish={(source) => finish(source, true)}
                            />
                        )}
                    </div>
                )}
            </div>
        </Page>
    );
}
