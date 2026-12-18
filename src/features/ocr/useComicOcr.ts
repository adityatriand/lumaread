import { useEffect, useRef, useState } from "react";
import { listOcrPages, type OcrWord } from "../../lib/db";
import { recognizeImage } from "./ocr";
import type { OcrStatus } from "./useOcr";

// Text recognition for a comic's pages (images), one page at a time: a page about to be read aloud first, the whole
// comic only when asked. Recognised pages are kept, so search and find work on them from then on.
export function useComicOcr(docId: string, urls: string[] | undefined) {
  const cache = useRef(new Map<number, OcrWord[]>());
  const queue = useRef<number[]>([]);
  const waiters = useRef(new Map<number, ((words?: OcrWord[]) => void)[]>());
  const running = useRef(false);
  const alive = useRef(true);
  const urlsRef = useRef(urls);
  urlsRef.current = urls;
  const [status, setStatus] = useState<OcrStatus>({ recognized: 0, total: 0, wholeBook: false });

  useEffect(() => {
    alive.current = true;
    listOcrPages(docId).then((pages) => {
      for (const p of pages) cache.current.set(p.page, p.words);
      if (alive.current) setStatus((s) => ({ ...s, recognized: cache.current.size }));
    }, () => undefined);
    return () => {
      alive.current = false;
      queue.current = [];
      for (const list of waiters.current.values()) list.forEach((resolve) => resolve(undefined));
      waiters.current.clear();
    };
  }, [docId]);

  useEffect(() => {
    if (urls) setStatus((s) => ({ ...s, total: urls.length }));
    void drain();
  }, [urls]);

  async function drain() {
    if (running.current) return;
    running.current = true;
    while (alive.current && urlsRef.current && queue.current.length) {
      const unit = queue.current.shift()!;
      if (!cache.current.has(unit) && urlsRef.current[unit]) {
        setStatus((s) => ({ ...s, busyPage: unit + 1, failed: false }));
        try {
          cache.current.set(unit, await recognizeImage(docId, unit, urlsRef.current[unit]));
        } catch {
          if (alive.current) setStatus((s) => ({ ...s, failed: true }));
        }
      }
      waiters.current.get(unit)?.forEach((resolve) => resolve(cache.current.get(unit)));
      waiters.current.delete(unit);
      if (alive.current) setStatus((s) => ({ ...s, recognized: cache.current.size, busyPage: undefined }));
    }
    running.current = false;
    if (alive.current) setStatus((s) => ({ ...s, wholeBook: false }));
  }

  return {
    status,
    // Words of a page, recognising it first (ahead of the queue) if needed; undefined if recognition fails
    ensure(unit: number): Promise<OcrWord[] | undefined> {
      const cached = cache.current.get(unit);
      if (cached) return Promise.resolve(cached);
      return new Promise((resolve) => {
        waiters.current.set(unit, [...(waiters.current.get(unit) ?? []), resolve]);
        queue.current = [unit, ...queue.current.filter((u) => u !== unit)];
        void drain();
      });
    },
    recognizeAll() {
      const total = urlsRef.current?.length ?? 0;
      const rest = Array.from({ length: total }, (_, i) => i).filter((i) => !cache.current.has(i) && !queue.current.includes(i));
      queue.current = [...queue.current, ...rest];
      setStatus((s) => ({ ...s, wholeBook: true }));
      void drain();
    },
  };
}
