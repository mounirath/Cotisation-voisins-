import { useEffect, useState } from 'react';
import type { LangCode } from '../types/condo';

const CACHE_STORAGE_KEY = 'copro54_tr_ar_v1';
const MAX_CACHE_ENTRIES = 500;
const MAX_CONCURRENT = 3;

const memoryCache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();
let cacheLoaded = false;

function loadCache() {
  if (cacheLoaded || typeof window === 'undefined') return;
  cacheLoaded = true;
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.length > 0) {
        memoryCache.set(k, v);
      }
    }
  } catch {
    // Ignore corrupted cache
  }
}

let saveTimer: number | null = null;
function scheduleSaveCache() {
  if (typeof window === 'undefined') return;
  if (saveTimer !== null) return;
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    try {
      const entries = Array.from(memoryCache.entries()).slice(-MAX_CACHE_ENTRIES);
      const obj: Record<string, string> = {};
      for (const [k, v] of entries) obj[k] = v;
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // Ignore storage quota errors
    }
  }, 500);
}

// Simple concurrency queue to keep translation responsive and avoid flooding
let activeRequests = 0;
const waitQueue: Array<() => void> = [];

function runQueued<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const execute = () => {
      activeRequests += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeRequests -= 1;
          const next = waitQueue.shift();
          if (next) next();
        });
    };
    if (activeRequests < MAX_CONCURRENT) {
      execute();
    } else {
      waitQueue.push(execute);
    }
  });
}

export function isMostlyArabic(text: string): boolean {
  const letters = text.match(/[\p{L}]/gu);
  if (!letters || letters.length === 0) return true; // numbers, punctuation, emojis only
  const arabicLetters = text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g);
  return (arabicLetters?.length || 0) / letters.length >= 0.6;
}

function shouldSkipTranslation(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  // Strip URLs before checking if any translatable letters remain
  const withoutUrls = trimmed.replace(/https?:\/\/[^\s]+/g, '').trim();
  if (!withoutUrls) return true;
  if (!/[\p{L}]/u.test(withoutUrls)) return true;
  if (isMostlyArabic(withoutUrls)) return true;
  return false;
}

async function fetchGoogleTranslateAr(text: string): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t&q=${encodeURIComponent(
    text
  )}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
  const parts = data[0] as unknown[];
  let out = '';
  for (const part of parts) {
    if (Array.isArray(part) && typeof part[0] === 'string') {
      out += part[0];
    }
  }
  return out.trim() || null;
}

async function fetchMyMemoryAr(text: string): Promise<string | null> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    text.slice(0, 480)
  )}&langpair=fr|ar`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    responseStatus?: number;
    responseData?: { translatedText?: string };
  };
  if (data.responseStatus !== 200) return null;
  const translated = data.responseData?.translatedText?.trim();
  return translated || null;
}

export async function translateToArabic(raw: string): Promise<string> {
  const text = raw.trim();
  if (shouldSkipTranslation(text)) return raw;

  loadCache();
  const cached = memoryCache.get(text);
  if (cached) return cached;

  const existingPromise = inflight.get(text);
  if (existingPromise) return existingPromise;

  const job = runQueued(async () => {
    // Protect URLs so clickable links stay intact after translation
    const urls: string[] = [];
    const masked = text.replace(/https?:\/\/[^\s]+/g, (m) => {
      const idx = urls.length;
      urls.push(m);
      return `[[URL_${idx}]]`;
    });

    let translated: string | null = null;
    try {
      translated = await fetchGoogleTranslateAr(masked);
    } catch {
      translated = null;
    }
    if (!translated) {
      try {
        translated = await fetchMyMemoryAr(masked);
      } catch {
        translated = null;
      }
    }
    if (!translated) {
      return raw;
    }

    const restored = translated.replace(/\[\[\s*URL_(\d+)\s*\]\]/gi, (_m, i) => {
      const idx = Number(i);
      return urls[idx] ?? '';
    });

    memoryCache.set(text, restored);
    if (memoryCache.size > MAX_CACHE_ENTRIES) {
      const firstKey = memoryCache.keys().next().value;
      if (firstKey !== undefined) memoryCache.delete(firstKey);
    }
    scheduleSaveCache();
    return restored;
  }).finally(() => {
    inflight.delete(text);
  });

  inflight.set(text, job);
  return job;
}

export function useAutoTranslate(text: string, lang: LangCode, enabled = true): {
  value: string;
  isTranslated: boolean;
  loading: boolean;
} {
  const trimmed = text.trim();
  const needsTranslation = lang === 'ar' && enabled && !shouldSkipTranslation(trimmed);

  loadCache();
  const initialCached = needsTranslation ? memoryCache.get(trimmed) : undefined;

  const [state, setState] = useState<{ src: string; value: string; loading: boolean }>({
    src: trimmed,
    value: initialCached ?? text,
    loading: needsTranslation && !initialCached,
  });

  useEffect(() => {
    if (!needsTranslation) {
      setState({ src: trimmed, value: text, loading: false });
      return;
    }

    loadCache();
    const cached = memoryCache.get(trimmed);
    if (cached) {
      setState({ src: trimmed, value: cached, loading: false });
      return;
    }

    let cancelled = false;
    setState({ src: trimmed, value: text, loading: true });

    void translateToArabic(trimmed).then((translated) => {
      if (cancelled) return;
      setState({ src: trimmed, value: translated, loading: false });
    });

    return () => {
      cancelled = true;
    };
  }, [text, trimmed, needsTranslation]);

  if (!needsTranslation) {
    return { value: text, isTranslated: false, loading: false };
  }

  const effectiveValue = state.src === trimmed ? state.value : initialCached ?? text;
  const isTranslated = effectiveValue.trim() !== trimmed;
  return {
    value: effectiveValue,
    isTranslated,
    loading: state.src === trimmed ? state.loading : !initialCached,
  };
}
