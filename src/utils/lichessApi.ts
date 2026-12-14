import { tr } from '../i18n/locales';

export interface LichessStudySummary {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface ParsedLichessStudyInput {
  studyId: string;
  chapterId?: string;
}

let requestChain: Promise<unknown> = Promise.resolve();

function enqueueLichessRequest<T>(task: () => Promise<T>): Promise<T> {
  const run = requestChain.then(task, task);
  requestChain = run.catch(() => undefined);
  return run;
}

export function parseLichessStudyInput(input: string): ParsedLichessStudyInput | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // match full url
  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?/i
  );
  if (urlMatch) {
    return {
      studyId: urlMatch[1],
      chapterId: urlMatch[2],
    };
  }

  // match raw 8 char study id
  if (/^[A-Za-z0-9]{8}$/.test(trimmed)) {
    return { studyId: trimmed };
  }

  return null;
}

export function getLichessStudyUrl(studyId: string, chapterId?: string): string {
  if (chapterId && !chapterId.startsWith('ch-')) {
    return `https://lichess.org/study/${studyId}/${chapterId}`;
  }
  return `https://lichess.org/study/${studyId}`;
}

export async function fetchLichessStudyPgn(
  studyId: string,
  signal?: AbortSignal
): Promise<string> {
  return enqueueLichessRequest(async () => {
    const params = new URLSearchParams({
      clocks: 'false',
      comments: 'true',
      variations: 'true',
      orientation: 'true',
    });

    const url = `https://lichess.org/api/study/${encodeURIComponent(studyId)}.pgn?${params.toString()}`;
    const res = await fetch(url, { signal });

    if (res.status === 404) {
      throw new Error(tr('Study not found or it is private on Lichess.'));
    }
    if (res.status === 429) {
      throw new Error(tr('Lichess rate limit reached. Wait a few seconds and try again.'));
    }
    if (!res.ok) {
      throw new Error(tr('Lichess API error ({status}).', { status: res.status }));
    }

    const text = await res.text();
    if (!text.trim() || text.trimStart().startsWith('<')) {
      throw new Error(tr('Received empty or invalid PGN from Lichess.'));
    }
    return text;
  });
}

export async function fetchLichessStudiesByUser(
  username: string,
  signal?: AbortSignal
): Promise<LichessStudySummary[]> {
  const cleanUser = username.trim().replace(/^@/, '');
  if (!cleanUser) return [];

  return enqueueLichessRequest(async () => {
    const url = `https://lichess.org/api/study/by/${encodeURIComponent(cleanUser)}`;
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/x-ndjson' },
    });

    if (res.status === 404) {
      throw new Error(tr('User "{user}" not found on Lichess.', { user: cleanUser }));
    }
    if (res.status === 429) {
      throw new Error(tr('Lichess rate limit reached. Wait a few seconds and try again.'));
    }
    if (!res.ok) {
      throw new Error(
        tr('Could not load studies for "{user}" ({status}).', {
          user: cleanUser,
          status: res.status,
        })
      );
    }

    const text = await res.text();
    const list: LichessStudySummary[] = [];

    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const obj = JSON.parse(trimmed) as Partial<LichessStudySummary>;
        if (typeof obj.id === 'string' && typeof obj.name === 'string') {
          list.push({
            id: obj.id,
            name: obj.name,
            createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : 0,
            updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
          });
        }
      } catch {
        // skip malformed ndjson line
      }
    }

    return list;
  });
}