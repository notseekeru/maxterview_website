import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, XAxis, YAxis } from "recharts";

import { RangeBar } from "@/components/OfferLetter";
import { Panel, Stat } from "@/components/PagePrimitives";
import { Card, CardContent } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent, DRAW_MS } from "@/components/ui/chart";
import { StateNote } from "@/components/ui/state";
import type { OfferBenefitStat, OfferGroup, OffersAnalytics } from "@/lib/api";
import { baseDelta, compactMoney, deltaTone, money, signedMoney, tierFill } from "@/lib/offers";
import { cn } from "@/lib/utils";

const MONTH_FORMAT = new Intl.DateTimeFormat("en-US", { month: "2-digit", year: "2-digit", timeZone: "UTC" });

const monthLabel = (month: string) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? month : MONTH_FORMAT.format(date);
};

export function OffersSection({ board }: { board: OffersAnalytics }) {
    if (board.offers.length === 0) {
        return (
            <Card>
                <CardContent className="pt-6">
                    <StateNote>No offers yet. Every interview that gets a review is priced from it: your communication scores set the level band, the position inside it, and which benefits you cleared.</StateNote>
                </CardContent>
            </Card>
        );
    }

    return (
        <div className="space-y-4">
            <OfferTiles board={board} />
            <div className="grid items-start gap-4 xl:grid-cols-2">
                <OfferTrend board={board} />
                <BandPosition groups={board.by_tier} />
            </div>
            <ByLevel groups={board.by_level} />
            <BenefitLadder benefits={board.benefits} offers={board.summary.count} />
        </div>
    );
}

function OfferTiles({ board }: { board: OffersAnalytics }) {
    const { summary } = board;
    const delta = baseDelta(board.activity);

    return (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <Stat label="Offers" value={String(summary.count)} />
            <Stat
                label="Average base"
                value={money(summary.avg_base)}
                delta={
                    delta && (
                        <span className={cn("font-mono text-xs tabular-nums", deltaTone(delta.amount))}>
                            {signedMoney(delta.amount)}
                            <span className="text-muted-foreground"> vs {monthLabel(delta.month)}</span>
                        </span>
                    )
                }
            />
            <Stat label="Lowest" value={money(summary.low_base)} />
            <Stat label="Highest" value={money(summary.high_base)} />
            <Stat label="Average total comp" value={money(summary.avg_total)} />
            <Stat label="Benefits per offer" value={summary.avg_benefits.toFixed(1)} />
        </div>
    );
}

const TREND_CONFIG: ChartConfig = { base: { label: "Mean base", color: "var(--chart-1)" } };

function OfferTrend({ board }: { board: OffersAnalytics }) {
    const points = board.activity.map((p) => ({ label: monthLabel(p.month), base: p.avg_base, offers: p.offers }));

    return (
        <Panel title="Offer trend" className="h-80">
            <ChartContainer defer config={TREND_CONFIG} className="h-60 w-full" role="group" aria-label="Offer trend: mean base salary by month">
                <LineChart data={points} accessibilityLayer margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" />
                    <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={compactMoney} domain={["dataMin - 20000", "dataMax + 10000"]} />
                    <ChartTooltip content={<ChartTooltipContent indicator="line" labelFormatter={(label: unknown, payload: readonly { payload?: { offers?: number } }[]) => `${label} · ${payload?.[0]?.payload?.offers ?? 0} offers`} formatter={(value) => money(Number(value))} />} />
                    <Line dataKey="base" type="monotone" animationDuration={DRAW_MS} stroke="var(--color-base)" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
            </ChartContainer>
        </Panel>
    );
}

const BAND_CONFIG: ChartConfig = { avg_performance: { label: "Up the band", color: "var(--chart-1)" } };

function BandPosition({ groups }: { groups: OfferGroup[] }) {
    return (
        <Panel title="How far up the band" className="h-80">
            <ChartContainer defer config={BAND_CONFIG} className="h-full w-full" role="group" aria-label="How far up the band: average performance by tier">
                <BarChart data={groups} accessibilityLayer layout="vertical" margin={{ left: 4, right: 16, top: 8, bottom: 0 }}>
                    <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                    <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
                    <YAxis type="category" dataKey="label" width={116} tickLine={false} axisLine={false} />
                    <ChartTooltip
                        cursor={false}
                        content={
                            <ChartTooltipContent
                                indicator="line"
                                formatter={(value, _name, item) => {
                                    const group = item?.payload as OfferGroup | undefined;
                                    return `${Math.round(Number(value))}% up the band${group ? ` · ${group.offers} offer${group.offers === 1 ? "" : "s"} · ${money(group.avg_base)} average base` : ""}`;
                                }}
                            />
                        }
                    />
                    <Bar dataKey="avg_performance" animationDuration={DRAW_MS} radius={4}>
                        {groups.map((g) => (
                            <Cell key={g.key} fill={tierFill(g.key)} />
                        ))}
                    </Bar>
                </BarChart>
            </ChartContainer>
        </Panel>
    );
}

function ByLevel({ groups }: { groups: OfferGroup[] }) {
    const max = Math.max(...groups.map((g) => g.high_base));

    return (
        <Panel title="By target level">
            <div className="space-y-3">
                {groups.map((g) => (
                    <div key={g.key} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span>{g.label}</span>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {money(g.avg_base)} avg · {money(g.low_base)} to {money(g.high_base)}
                            </span>
                        </div>
                        <RangeBar start={g.low_base} end={g.high_base} avg={g.avg_base} max={max} />
                    </div>
                ))}
            </div>
        </Panel>
    );
}

function BenefitLadder({ benefits, offers }: { benefits: OfferBenefitStat[]; offers: number }) {
    return (
        <Panel title="Benefits earned">
            <div className="grid gap-x-8 gap-y-2.5 md:grid-cols-2">
                {benefits.map((b) => (
                    <div key={b.key} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span className={b.offers === 0 ? "text-muted-foreground" : undefined}>{b.label}</span>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{b.offers === 0 ? "never granted" : `${b.offers} of ${offers} · ${b.rate}%`}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${b.rate}%` }} />
                        </div>
                    </div>
                ))}
            </div>
        </Panel>
    );
}
