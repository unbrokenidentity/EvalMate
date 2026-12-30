import { tr, type AppLanguage } from '../i18n/locales';

const STORAGE_KEY = 'evalmate-studio-tr-v1';
const MAX_CACHE_ENTRIES = 200;

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ||
  'http://localhost:4000';

const memoryCache = new Map<string, string>();
let storageLoaded = false;

const CHESS_AND_CODE_REGEX =
  /(`[^`]+`|\b(?:O-O-O|O-O)(?:[+#])?(?=\s|$|[.,;:!?)\]-])|\b(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])(?:=[QRBN])?[+#]?(?=\s|$|[.,;:!?)\]-])|\b\d+\.{1,3}(?=\s|$|[A-Za-z]))/g;

function loadStorageCache(): void {
  if (storageLoaded || typeof window === 'undefined') return;
  storageLoaded = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Array<[string, string]>;
    if (!Array.isArray(parsed)) return;
    for (const entry of parsed) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string') {
        memoryCache.set(entry[0], entry[1]);
      }
    }
  } catch {
  }
}

function saveStorageCache(): void {
  if (typeof window === 'undefined') return;
  try {
    while (memoryCache.size > MAX_CACHE_ENTRIES) {
      const oldest = memoryCache.keys().next().value;
      if (!oldest) break;
      memoryCache.delete(oldest);
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(memoryCache.entries())));
  } catch {
  }
}

function maskChessTokens(text: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const masked = text.replace(CHESS_AND_CODE_REGEX, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `[[${idx}]]`;
  });
  return { masked, tokens };
}

function unmaskChessTokens(text: string, tokens: string[]): string {
  return text.replace(/\[\[\s*(\d+)\s*\]\]/g, (full, rawIdx: string) => {
    const idx = Number(rawIdx);
    return Number.isInteger(idx) && tokens[idx] !== undefined ? tokens[idx] : full;
  });
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function splitForMyMemory(text: string, maxBytes = 420): string[] {
  const lines = text.split('\n');
  const chunks: string[] = [];

  for (const line of lines) {
    if (!line.trim()) {
      chunks.push('');
      continue;
    }
    if (utf8ByteLength(line) <= maxBytes) {
      chunks.push(line);
      continue;
    }

    const words = line.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (utf8ByteLength(candidate) <= maxBytes) {
        current = candidate;
      } else {
        if (current) chunks.push(current);
        current = word;
      }
    }
    if (current) chunks.push(current);
  }

  return chunks;
}

function guessSourceLang(text: string): 'en' | 'ru' {
  return /[а-яА-ЯёЁ]/.test(text) ? 'ru' : 'en';
}

async function translateViaBackend(
  endpoint: string,
  masked: string,
  targetLang: Exclude<AppLanguage, 'en'>,
  signal?: AbortSignal
): Promise<string> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: masked, target: targetLang }),
    signal,
  });
  if (!res.ok) {
    throw new Error(tr('Translation failed ({status})', { status: res.status }));
  }
  const data = (await res.json()) as { translatedText?: string };
  if (!data.translatedText?.trim()) {
    throw new Error(tr('Empty translation response'));
  }
  return data.translatedText;
}

async function translateViaMyMemory(
  masked: string,
  targetLang: Exclude<AppLanguage, 'en'>,
  signal?: AbortSignal
): Promise<string> {
  const sourceLang = guessSourceLang(masked);
  if (sourceLang === targetLang) return masked;

  const chunks = splitForMyMemory(masked);
  const translatedChunks: string[] = [];

  for (const chunk of chunks) {
    if (!chunk.trim()) {
      translatedChunks.push('');
      continue;
    }
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      chunk
    )}&langpair=${encodeURIComponent(`${sourceLang}|${targetLang}`)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(tr('Translation failed ({status})', { status: res.status }));
    }
    const data = (await res.json()) as {
      responseStatus?: number;
      responseDetails?: string;
      responseData?: { translatedText?: string };
    };
    if (data.responseStatus !== 200 || !data.responseData?.translatedText) {
      throw new Error(data.responseDetails || tr('Empty translation response'));
    }
    translatedChunks.push(data.responseData.translatedText);
  }

  return translatedChunks.join('\n');
}

export function getCachedCommentTranslation(text: string, targetLang: AppLanguage): string | null {
  loadStorageCache();
  return memoryCache.get(`${targetLang}:${text}`) ?? null;
}

export async function translateChessComment(
  text: string,
  targetLang: Exclude<AppLanguage, 'en'>,
  signal?: AbortSignal
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return text;

  loadStorageCache();
  const cacheKey = `${targetLang}:${trimmed}`;
  const cached = memoryCache.get(cacheKey);
  if (cached) return cached;

  const { masked, tokens } = maskChessTokens(trimmed);
  const customEndpoint = (import.meta.env.VITE_TRANSLATE_URL as string | undefined)?.trim();
  const backendEndpoint = customEndpoint || `${API_BASE}/api/translate`;

  let translatedMasked = '';

  try {
    translatedMasked = await translateViaBackend(backendEndpoint, masked, targetLang, signal);
  } catch (err) {
    if (signal?.aborted) throw err;
    translatedMasked = await translateViaMyMemory(masked, targetLang, signal);
  }

  if (!translatedMasked.trim()) {
    throw new Error(tr('Empty translation response'));
  }

  const finalResult = unmaskChessTokens(translatedMasked, tokens);
  memoryCache.set(cacheKey, finalResult);
  saveStorageCache();
  return finalResult;
}