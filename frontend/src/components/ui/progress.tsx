import * as React from "react";

import { cn } from "@/lib/utils";

interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
    value?: number;
}

// scaleX, not width: compositor-only. Not shadcn's `flex-1 w-full` child either: it renders full
// width in a non-flex parent and fakes the value by clipping.
const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(({ className, value, ...props }, ref) => {
    const pct = Math.min(100, Math.max(0, value ?? 0));
    return (
        <div ref={ref} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className={cn("relative h-2 w-full overflow-hidden rounded-full bg-muted", className)} {...props}>
            <div className="h-full w-full origin-left rounded-full bg-primary transition-transform" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
    );
});
Progress.displayName = "Progress";

export { Progress };
