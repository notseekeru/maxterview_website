import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { httpInstrumentationMiddleware } from "@hono/otel";
import { type Attributes, context, type Gauge, type Histogram, metrics, type Span, trace } from "@opentelemetry/api";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { AggregationType, InstrumentType, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { NodeSDK } from "@opentelemetry/sdk-node";
import type { Context, MiddlewareHandler } from "hono";
import { routePath } from "hono/route";
import pino from "pino";
import { config } from "./config/env.ts";

const HEALTH_PATH = "/api/health";
const EXPORT_TIMEOUT_MS = 5_000;
const METRIC_EXPORT_INTERVAL_MS = 60_000;
const HEARTBEAT_INTERVAL_MS = 30_000;
const STARTED = performance.now();

// The SDK's default boundaries are written for milliseconds but applied whatever the unit, so with unit "s" every request lands in one bucket.
const BUCKET_BOUNDARIES_S = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 40, 60, 120];

// Every number this service exports, and what each one is. A name outside this map does not compile.
const SIGNALS = {
    "http.server.request.duration": { kind: "histogram", unit: "s" },
    "llm.client.call.duration": { kind: "histogram", unit: "s" },
    "db.pool.wait.duration": { kind: "histogram", unit: "s" },
    "db.query.duration": { kind: "histogram", unit: "s" },
    "db.pool.size": { kind: "gauge", unit: "1" },
    "db.pool.idle": { kind: "gauge", unit: "1" },
    "app.uptime": { kind: "gauge", unit: "1" },
} as const;

type Signal = keyof typeof SIGNALS;
type Instrument = Histogram | Gauge;

let sdk: NodeSDK | null = null;
const instruments = new Map<Signal, Instrument>();

export function enabled(): boolean {
    return config.otelExporterOtlpEndpoint !== "";
}

// A meter created before the SDK starts is a no-op for the life of the process, so an instrument is only worth keeping once `sdk` exists.
function instrument(name: Signal): Instrument {
    const cached = instruments.get(name);
    if (cached !== undefined) return cached;
    const { kind, unit } = SIGNALS[name];
    const meter = metrics.getMeter("maxterview");
    const created = kind === "histogram" ? meter.createHistogram(name, { unit }) : meter.createGauge(name, { unit });
    if (sdk !== null) instruments.set(name, created);
    return created;
}

export function record(name: Signal, value: number, attributes: Attributes = {}): void {
    instrument(name).record(value, attributes);
}

export function startSpan(name: string, attributes: Attributes = {}): Span {
    return trace.getTracer("maxterview").startSpan(name, { attributes });
}

// A streaming call site yields mid-span, so it holds the handle from startSpan() instead of a callback.
export async function withSpan<T>(name: string, attributes: Attributes, fn: (span: Span) => Promise<T>): Promise<T> {
    return trace.getTracer("maxterview").startActiveSpan(name, { attributes }, async (span) => {
        try {
            return await fn(span);
        } catch (err) {
            span.setAttribute("error.type", err instanceof Error ? err.name : String(err));
            throw err;
        } finally {
            span.end();
        }
    });
}

type RequestState = { request_id: string };
const requestStore = new AsyncLocalStorage<RequestState>();

// Read at log time, so no call site has to thread the request or span ids into its own fields.
function contextFields(): Record<string, string> {
    const fields: Record<string, string> = { ...requestStore.getStore() };
    const span = trace.getSpan(context.active())?.spanContext();
    if (span !== undefined && span.traceId !== "00000000000000000000000000000000") {
        fields.trace_id = span.traceId;
        fields.span_id = span.spanId;
    }
    return fields;
}

// `warning`, not pino's `warn`: the level vocabulary stays the Python's, which the Grafana rules read.
function level(name: string): string {
    const value = name.toLowerCase();
    return value === "warning" ? "warn" : value === "critical" ? "fatal" : value;
}

const logger = pino({
    level: level(config.logLevel),
    base: { env: config.appEnv },
    // `timestamp` rather than `time`, and no space after `:` or `,`: the Loki datasource's derived field is a regex over the raw line with no room for whitespace.
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
    formatters: { level: (label) => ({ level: label === "warn" ? "warning" : label }) },
    mixin: contextFields,
});

type Fields = Record<string, unknown>;

function emit(method: "debug" | "info" | "warn" | "error"): (event: string, fields?: Fields) => void {
    return (event, fields) => logger[method]({ event, ...fields });
}

export const log = { debug: emit("debug"), info: emit("info"), warning: emit("warn"), error: emit("error") };

// @hono/otel contributes no metric here: record() owns http.server.request.duration, this only opens the span.
const requestSpan = httpInstrumentationMiddleware({ captureActiveRequests: false });

// The probe gets no span, no line and no sample: it measures the kubelet, not the app.
export const httpSpan: MiddlewareHandler = async (c, next) => {
    if (c.req.path === HEALTH_PATH) return next();
    return requestSpan(c, next);
};

function finishRequest(c: Context, started: number, status: number): void {
    const elapsed = (performance.now() - started) / 1000;
    record("http.server.request.duration", elapsed, {
        "http.request.method": c.req.method,
        "http.route": routePath(c),
        "http.response.status_code": status,
    });
    log.info("http.request", {
        method: c.req.method,
        path: c.req.path,
        status,
        duration_ms: Math.round(elapsed * 10000) / 10,
        user: (c.var as { user_sub?: string }).user_sub ?? null,
        interview_id: c.req.param("interview_id") ?? null,
    });
}

export const requestContext: MiddlewareHandler = async (c, next) => {
    const requestId = randomUUID().replaceAll("-", "");
    const started = performance.now();

    await requestStore.run({ request_id: requestId }, async () => {
        let status = 500;
        try {
            await next();
            status = c.res.status;
        } finally {
            c.header("X-Request-ID", requestId);
            if (c.req.path !== HEALTH_PATH) finishRequest(c, started, status);
        }
    });
};

export function configure(): boolean {
    if (!enabled() || sdk !== null) return false;
    const endpoint = config.otelExporterOtlpEndpoint;
    sdk = new NodeSDK({
        resource: resourceFromAttributes({ "service.name": "maxterview-backend", "deployment.environment": config.appEnv }),
        traceExporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces`, timeoutMillis: EXPORT_TIMEOUT_MS }),
        metricReaders: [
            new PeriodicExportingMetricReader({
                exporter: new OTLPMetricExporter({ url: `${endpoint}/v1/metrics`, timeoutMillis: EXPORT_TIMEOUT_MS }),
                exportIntervalMillis: METRIC_EXPORT_INTERVAL_MS,
            }),
        ],
        views: [{ instrumentType: InstrumentType.HISTOGRAM, instrumentUnit: "s", aggregation: { type: AggregationType.EXPLICIT_BUCKET_HISTOGRAM, options: { boundaries: BUCKET_BOUNDARIES_S } } }],
    });
    sdk.start();
    for (const name of Object.keys(SIGNALS) as Signal[]) instrument(name);
    return true;
}

export function heartbeat(): NodeJS.Timeout {
    const beat = () => record("app.uptime", (performance.now() - STARTED) / 1000);
    beat();
    return setInterval(beat, HEARTBEAT_INTERVAL_MS);
}

export async function shutdown(): Promise<void> {
    const current = sdk;
    sdk = null;
    if (current === null) return;
    try {
        await current.shutdown();
    } catch {}
}
