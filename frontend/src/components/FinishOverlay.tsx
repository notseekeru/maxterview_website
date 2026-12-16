import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/spinner";
import { ALL_DIMS } from "@/lib/dimensions";
import { cn } from "@/lib/utils";

const STAGES = [
    { afterMs: 0, label: "Reading your transcript" },
    { afterMs: 7000, label: `Scoring ${ALL_DIMS.length} dimensions` },
    { afterMs: 18000, label: "Annotating your answers" },
];

export function FinishOverlay({ open, title, done, onDismiss }: { open: boolean; title: string; done: boolean; onDismiss: () => void }) {
    const [elapsedMs, setElapsedMs] = useState(0);

    useEffect(() => {
        const started = Date.now();
        const tick = setInterval(() => setElapsedMs(Date.now() - started), 500);
        return () => clearInterval(tick);
    }, []);

    const active = done ? STAGES.length : STAGES.reduce((n, stage, i) => (elapsedMs >= stage.afterMs ? i : n), 0);

    return (
        <Modal open={open} onClose={onDismiss} title={title}>
            <p className="text-muted-foreground">{done ? "All three passes are through. Your review is ready." : "Three passes over your answers: read, score, annotate"}</p>
            <ul className="space-y-2.5">
                {STAGES.map((stage, i) => (
                    <li key={stage.label} className={cn("flex items-center gap-2.5 text-sm", i > active && "text-muted-foreground")}>
                        {i < active ? (
                            <span aria-hidden className="inline-flex size-4 shrink-0 items-center justify-center text-xs text-primary">
                                ✓
                            </span>
                        ) : i === active ? (
                            <Spinner label="Running" className="border-primary" />
                        ) : (
                            <span aria-hidden className="inline-flex size-4 shrink-0 items-center justify-center text-xs text-muted-foreground">
                                ○
                            </span>
                        )}
                        <span className={i === active ? "font-medium" : undefined}>{stage.label}</span>
                    </li>
                ))}
            </ul>
            <div className="flex items-center justify-between">
                {done ? (
                    <span role="status" className="flex items-center gap-1.5 text-sm font-medium text-primary">
                        <span aria-hidden>✓</span>
                        Done: your review is ready
                    </span>
                ) : (
                    <Button variant="ghost" size="sm" onClick={onDismiss}>
                        Read the transcript
                    </Button>
                )}
            </div>
        </Modal>
    );
}
