import type { ExtractedSummary } from "./summarize";

export type JobProgress = { message?: string; done?: number; total?: number };

type Listener = (p: JobProgress) => void;

type Job = {
  docId: string;
  controller: AbortController;
  promise: Promise<ExtractedSummary>;
  last: JobProgress;
  listeners: Set<Listener>;
};

let active: Job | undefined;

export function getSummaryJob(docId: string): Job | undefined {
  return active?.docId === docId ? active : undefined;
}

/** One AI rewrite per doc — reopen attaches instead of restarting from 1. */
export function runSummaryJob(
  docId: string,
  run: (report: (p: JobProgress) => void, signal: AbortSignal) => Promise<ExtractedSummary>,
): Promise<ExtractedSummary> {
  const existing = getSummaryJob(docId);
  if (existing) return existing.promise;

  const listeners = new Set<Listener>();
  const controller = new AbortController();
  const job: Job = {
    docId,
    controller,
    last: {},
    listeners,
    promise: Promise.resolve().then(() =>
      run((p) => {
        job.last = { ...job.last, ...p };
        for (const l of listeners) l(job.last);
      }, controller.signal),
    ),
  };
  active = job;
  job.promise
    .finally(() => {
      if (active === job) active = undefined;
    })
    .catch(() => undefined); // the caller handles the failure or cancel; this copy of the promise only cleans up
  return job.promise;
}

/** Stops the AI rewrite after the step it is on (a book chunk; a first model download finishes and stays cached). */
export function cancelSummaryJob(docId: string) {
  const job = getSummaryJob(docId);
  if (!job) return;
  job.controller.abort();
  active = undefined; // free at once, so the dialog can start again
}

export function subscribeSummaryJob(docId: string, listener: Listener): () => void {
  const job = getSummaryJob(docId);
  if (!job) return () => undefined;
  job.listeners.add(listener);
  listener(job.last);
  return () => {
    job.listeners.delete(listener);
  };
}
