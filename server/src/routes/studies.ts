import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { StudyModel } from '../models/Study.js';
import { SyncStateModel } from '../models/SyncState.js';
import { createRateLimit } from '../utils/rateLimit.js';
import {
  downloadStudyPgnFromLichess,
  extractStudyId,
  extractStudyMeta,
  listUserStudiesFromLichess,
  fetchAllChapterModesFromLichess,
  scrapeLichessCatalogPage,
  studyHasPlayableChapter,
  type StudyCategory,
  type StudyMode,
} from '../utils/lichessImport.js';

export const studiesRouter = Router();

const VALID_CATEGORIES = new Set<StudyCategory>(['openings', 'games', 'endgames', 'tactics']);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CATALOG_SERVER_CACHE_TTL_MS = 60_000;
const catalogServerCache = new Map<string, { expiresAt: number; payload: unknown }>();

function clearServerCatalogCache(): void {
  catalogServerCache.clear();
}

function adminKeysMatch(provided: string, configured: string): boolean {
  const providedHash = createHash('sha256').update(provided).digest();
  const configuredHash = createHash('sha256').update(configured).digest();
  return timingSafeEqual(providedHash, configuredHash);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const configuredKey = process.env.ADMIN_KEY?.trim();
  if (!configuredKey) {
    res.status(503).json({ error: 'ADMIN_KEY is not configured on the server.' });
    return;
  }
  const provided = req.header('x-admin-key')?.trim();
  if (!provided || !adminKeysMatch(provided, configuredKey)) {
    res.status(401).json({ error: 'Invalid admin key.' });
    return;
  }
  next();
}

// paginated catalog (no raw pgn)
studiesRouter.get('/studies', async (req: Request, res: Response) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'popular';
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(60, Math.max(1, parseInt(String(req.query.limit ?? '24'), 10) || 24));

    const cacheKey = `${category}:${sort}:${page}:${limit}:${q.toLowerCase()}`;
    const cached = catalogServerCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
      res.json(cached.payload);
      return;
    }

    const filter: Record<string, unknown> = {};
    if (category !== 'all' && VALID_CATEGORIES.has(category as StudyCategory)) {
      filter.category = category;
    }

    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: rx }, { author: rx }, { description: rx }, { tags: rx }];
    }

    const sortSpec: Record<string, 1 | -1> =
      sort === 'recent'
        ? { createdAt: -1 }
        : sort === 'title'
          ? { title: 1 }
          : { views: -1, createdAt: -1 };

    const [items, total] = await Promise.all([
      StudyModel.find(filter)
        .select('studyId title author category level description tags defaultMode chaptersCount views sourceFetchedAt')
        .sort(sortSpec)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      StudyModel.countDocuments(filter),
    ]);

    const payload = {
      items: items.map((doc) => ({
        id: doc.studyId,
        title: doc.title,
        author: doc.author ?? 'Lichess Community',
        category: doc.category,
        level: doc.level,
        description: doc.description,
        tags: doc.tags,
        defaultMode: doc.defaultMode,
        chaptersCount: doc.chaptersCount,
        views: doc.views,
        sourceFetchedAt: doc.sourceFetchedAt,
      })),
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };

    if (!q && catalogServerCache.size < 100) {
      catalogServerCache.set(cacheKey, {
        expiresAt: Date.now() + CATALOG_SERVER_CACHE_TTL_MS,
        payload,
      });
    }

    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
    res.json(payload);
  } catch (err) {
    console.error('GET /api/studies error:', err);
    res.status(500).json({ error: 'Failed to load studies catalog.' });
  }
});

const AUTO_REFRESH_MS = 1000 * 60 * 60 * 6;
const MANUAL_REFRESH_COOLDOWN_MS = 1000 * 60 * 10;
const REFRESH_WAIT_TIMEOUT_MS = 3500;

interface RefreshedStudyFields {
  rawPgn: string;
  chaptersCount: number;
  tags: string[];
  description: string;
  sourceFetchedAt: Date;
  chapterModes?: Record<string, StudyMode>;
  defaultMode?: StudyMode;
}

const inflightRefreshes = new Map<string, Promise<RefreshedStudyFields | null>>();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

async function refreshStudyInDb(params: {
  studyId: string;
  currentRawPgn: string;
  currentChaptersCount: number;
  currentTags: string[];
  currentDescription: string;
  currentChapterModes?: Record<string, StudyMode>;
  currentDefaultMode?: StudyMode;
  fetchChapterModes?: boolean;
}): Promise<RefreshedStudyFields | null> {
  const existing = inflightRefreshes.get(params.studyId);
  if (existing) return existing;

  const task = (async (): Promise<RefreshedStudyFields | null> => {
    try {
      const freshPgn = await downloadStudyPgnFromLichess(params.studyId);
      const now = new Date();

      if (freshPgn === params.currentRawPgn) {
        await StudyModel.updateOne(
          { studyId: params.studyId },
          { $set: { sourceFetchedAt: now } }
        ).exec();

        return {
          rawPgn: params.currentRawPgn,
          chaptersCount: params.currentChaptersCount,
          tags: params.currentTags,
          description: params.currentDescription,
          sourceFetchedAt: now,
        };
      }

      const extracted = extractStudyMeta(params.studyId, freshPgn);
      const isGenericDesc =
        !params.currentDescription ||
        /^\d+\s+chapters?\s+imported from Lichess\.$/i.test(params.currentDescription);
      const nextDescription = isGenericDesc ? extracted.description : params.currentDescription;

      let chapterModes: Record<string, StudyMode> = params.currentChapterModes ?? {};
      let overallDefaultMode: StudyMode =
        params.currentDefaultMode ?? extracted.detectedMode;
      let chapterModesSyncedAt: Date | null = null;

      if (params.fetchChapterModes) {
        try {
          const modesResult = await fetchAllChapterModesFromLichess(params.studyId, freshPgn);
          chapterModes = modesResult.chapterModes;
          overallDefaultMode = modesResult.overallDefaultMode;
          chapterModesSyncedAt = new Date();
        } catch (err) {
          console.warn(
            `Failed to fetch chapter modes for ${params.studyId}:`,
            err instanceof Error ? err.message : err
          );
        }
      }

      await StudyModel.updateOne(
        { studyId: params.studyId },
        {
          $set: {
            rawPgn: extracted.rawPgn,
            chaptersCount: extracted.chaptersCount,
            tags: extracted.tags,
            description: nextDescription,
            sourceFetchedAt: now,
            chapterModes,
            ...(chapterModesSyncedAt ? { chapterModesSyncedAt } : {}),
            defaultMode: overallDefaultMode,
          },
        }
      ).exec();

      return {
        rawPgn: extracted.rawPgn,
        chaptersCount: extracted.chaptersCount,
        tags: extracted.tags,
        description: nextDescription,
        sourceFetchedAt: now,
        chapterModes,
        defaultMode: overallDefaultMode,
      };
    } catch {
      return null;
    } finally {
      inflightRefreshes.delete(params.studyId);
    }
  })();

  inflightRefreshes.set(params.studyId, task);
  return task;
}

studiesRouter.get('/studies/:studyId', async (req: Request, res: Response) => {
  try {
    const studyId = String(req.params.studyId ?? '').trim();
    const doc = await StudyModel.findOne({ studyId }).select('-__v').lean();
    if (!doc) {
      res.status(404).json({ error: 'Study not found in EvalMate catalog.' });
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    const lastFetchedMs = doc.sourceFetchedAt ? new Date(doc.sourceFetchedAt).getTime() : 0;
    const ageMs = Date.now() - lastFetchedMs;
    const needsRefresh = forceRefresh
      ? ageMs >= MANUAL_REFRESH_COOLDOWN_MS
      : ageMs >= AUTO_REFRESH_MS;

    let refreshed: RefreshedStudyFields | null = null;
    if (needsRefresh) {
      const refreshPromise = refreshStudyInDb({
        studyId,
        currentRawPgn: doc.rawPgn,
        currentChaptersCount: doc.chaptersCount,
        currentTags: doc.tags,
        currentDescription: doc.description,
        currentChapterModes:
          (doc as { chapterModes?: Record<string, StudyMode> }).chapterModes ?? {},
        currentDefaultMode: doc.defaultMode as StudyMode,
        fetchChapterModes: forceRefresh,
      });
      refreshed = forceRefresh
        ? await refreshPromise
        : await withTimeout(refreshPromise, REFRESH_WAIT_TIMEOUT_MS);
    }

    void StudyModel.updateOne({ studyId }, { $inc: { views: 1 } }).exec();

    res.json({
      id: doc.studyId,
      title: doc.title,
      author: doc.author ?? null,
      category: doc.category,
      level: doc.level,
      description: refreshed ? refreshed.description : doc.description,
      tags: refreshed ? refreshed.tags : doc.tags,
      defaultMode: refreshed?.defaultMode ?? doc.defaultMode,
      chapterModes: refreshed?.chapterModes ?? (doc as { chapterModes?: Record<string, StudyMode> }).chapterModes ?? {},
      chaptersCount: refreshed ? refreshed.chaptersCount : doc.chaptersCount,
      views: doc.views + 1,
      rawPgn: refreshed ? refreshed.rawPgn : doc.rawPgn,
      sourceFetchedAt: refreshed ? refreshed.sourceFetchedAt : doc.sourceFetchedAt,
    });
  } catch (err) {
    console.error('GET /api/studies/:studyId error:', err);
    res.status(500).json({ error: 'Failed to load study.' });
  }
});

async function importSingleStudy(params: {
  urlOrId: string;
  category?: string;
  level?: string;
  defaultMode?: string;
  title?: string;
  description?: string;
  tags?: string[];
  skipChapterModes?: boolean;
}) {
  const studyId = extractStudyId(params.urlOrId);
  if (!studyId) {
    throw new Error(`Invalid Lichess study URL or ID: "${params.urlOrId}"`);
  }

  const rawPgn = await downloadStudyPgnFromLichess(studyId);
  const extracted = extractStudyMeta(studyId, rawPgn);

  let chapterModes: Record<string, StudyMode> = {};
  let overallDefaultMode: StudyMode = extracted.detectedMode;

  if (!params.skipChapterModes) {
    try {
      const modesResult = await fetchAllChapterModesFromLichess(studyId, rawPgn);
      chapterModes = modesResult.chapterModes;
      overallDefaultMode = modesResult.overallDefaultMode;
    } catch (err) {
      console.warn(`Failed to fetch chapter modes for ${studyId}:`, err instanceof Error ? err.message : err);
    }
  }

  const category: StudyCategory = VALID_CATEGORIES.has(params.category as StudyCategory)
    ? (params.category as StudyCategory)
    : extracted.detectedCategory;
  const defaultMode: StudyMode =
    params.defaultMode === 'interactive' || params.defaultMode === 'study'
      ? params.defaultMode
      : overallDefaultMode;

  const doc = await StudyModel.findOneAndUpdate(
    { studyId },
    {
      $set: {
        studyId,
        title: params.title?.trim() || extracted.title,
        author: extracted.author ?? 'Lichess Community',
        description: params.description?.trim() || extracted.description,
        category,
        level: params.level?.trim() || 'Club',
        tags:
          Array.isArray(params.tags) && params.tags.length > 0
            ? params.tags
            : extracted.tags,
        defaultMode,
        chaptersCount: extracted.chaptersCount,
        rawPgn: extracted.rawPgn,
        sourceFetchedAt: new Date(),
        chapterModes,
        chapterModesSyncedAt: new Date(),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )
    .select('-rawPgn -__v')
    .lean();

  return doc;
}

const inflightPublicImports = new Map<string, Promise<{ doc: any; added: boolean }>>();

function publicStudyPayload(doc: any, addedToCatalog: boolean) {
  return {
    id: doc.studyId,
    title: doc.title,
    author: doc.author ?? 'Lichess Community',
    category: doc.category,
    level: doc.level,
    description: doc.description,
    tags: doc.tags,
    defaultMode: doc.defaultMode,
    chapterModes: doc.chapterModes ?? {},
    chaptersCount: doc.chaptersCount,
    views: doc.views ?? 0,
    rawPgn: doc.rawPgn,
    sourceFetchedAt: doc.sourceFetchedAt,
    addedToCatalog,
  };
}

const publicImportRateLimit = createRateLimit({
  windowMs: 60_000,
  max: 30,
  prefix: 'studies-public',
});

studiesRouter.post('/studies/public', publicImportRateLimit, async (req: Request, res: Response) => {
  try {
    const rawInput = typeof req.body?.urlOrId === 'string' ? req.body.urlOrId : '';
    const studyId = extractStudyId(rawInput);
    if (!studyId || !/^[A-Za-z0-9]{8}$/.test(studyId)) {
      res.status(400).json({ error: 'Invalid Lichess study URL or ID.' });
      return;
    }

    const existing = await StudyModel.findOne({ studyId }).select('-__v').lean();
    if (existing) {
      res.json(publicStudyPayload(existing, false));
      return;
    }

    let task = inflightPublicImports.get(studyId);
    if (!task) {
      task = (async () => {
        const existingNow = await StudyModel.findOne({ studyId }).select('-__v').lean();
        if (existingNow) {
          return { doc: existingNow, added: false };
        }

        const rawPgn = await downloadStudyPgnFromLichess(studyId);
        const extracted = extractStudyMeta(studyId, rawPgn);
        if (extracted.chaptersCount < 1 || !studyHasPlayableChapter(rawPgn)) {
          throw new Error('Study has no chapters with moves.');
        }

        const doc = await StudyModel.findOneAndUpdate(
          { studyId },
          {
            $setOnInsert: {
              studyId,
              title: extracted.title,
              author: extracted.author ?? 'Lichess Community',
              description: extracted.description,
              category: extracted.detectedCategory,
              level: 'All Levels',
              tags: extracted.tags,
              defaultMode: extracted.detectedMode,
              chaptersCount: extracted.chaptersCount,
              rawPgn: extracted.rawPgn,
              sourceFetchedAt: new Date(),
              chapterModes: {},
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        ).lean();

        clearServerCatalogCache();

        let responseDoc = doc;
        if (process.env.VERCEL) {
          try {
            const modesResult = await fetchAllChapterModesFromLichess(studyId, extracted.rawPgn);
            const syncedAt = new Date();
            await StudyModel.updateOne(
              { studyId },
              {
                $set: {
                  chapterModes: modesResult.chapterModes,
                  defaultMode: modesResult.overallDefaultMode,
                  chapterModesSyncedAt: syncedAt,
                },
              }
            ).exec();
            clearServerCatalogCache();
            responseDoc = {
              ...doc,
              chapterModes: modesResult.chapterModes,
              defaultMode: modesResult.overallDefaultMode,
              chapterModesSyncedAt: syncedAt,
            };
          } catch (err) {
            console.warn(
              `Failed to fetch chapter modes for ${studyId}:`,
              err instanceof Error ? err.message : err
            );
          }
        } else {
          void fetchAllChapterModesFromLichess(studyId, extracted.rawPgn)
            .then(async (modesResult) => {
              await StudyModel.updateOne(
                { studyId },
                {
                  $set: {
                    chapterModes: modesResult.chapterModes,
                    defaultMode: modesResult.overallDefaultMode,
                    chapterModesSyncedAt: new Date(),
                  },
                }
              ).exec();
              clearServerCatalogCache();
            })
            .catch((err) => {
              console.warn(
                `Failed to fetch chapter modes for ${studyId}:`,
                err instanceof Error ? err.message : err
              );
            });
        }

        return { doc: responseDoc, added: true };
      })().finally(() => inflightPublicImports.delete(studyId));
      inflightPublicImports.set(studyId, task);
    }

    const { doc, added } = await task;
    res.json(publicStudyPayload(doc, added));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to import study.';
    res.status(400).json({ error: msg });
  }
});

// import single study
studiesRouter.post('/admin/studies/import', requireAdmin, async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      urlOrId?: string;
      category?: string;
      level?: string;
      defaultMode?: string;
      title?: string;
      description?: string;
      tags?: string[];
    };

    if (!body?.urlOrId) {
      res.status(400).json({ error: 'urlOrId is required.' });
      return;
    }

    const doc = await importSingleStudy({
      urlOrId: body.urlOrId,
      category: body.category,
      level: body.level,
      defaultMode: body.defaultMode,
      title: body.title,
      description: body.description,
      tags: body.tags,
    });

    clearServerCatalogCache();
    res.json({ ok: true, study: doc });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to import study.';
    res.status(400).json({ error: message });
  }
});

// batch import by list of urls/ids or by lichess username
studiesRouter.post(
  '/admin/studies/import-batch',
  requireAdmin,
  async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        urls?: string[];
        username?: string;
        category?: string;
        level?: string;
        defaultMode?: string;
        skipExisting?: boolean;
      };

      const targets: Array<{ urlOrId: string; title?: string }> = [];

      if (body.username?.trim()) {
        const userList = await listUserStudiesFromLichess(body.username);
        for (const item of userList) {
          targets.push({ urlOrId: item.id, title: item.name });
        }
      }

      if (Array.isArray(body.urls)) {
        for (const raw of body.urls) {
          if (typeof raw === 'string' && raw.trim()) {
            targets.push({ urlOrId: raw.trim() });
          }
        }
      }

      if (targets.length === 0) {
        res.status(400).json({ error: 'Provide urls[] or username.' });
        return;
      }

      const imported: string[] = [];
      const skipped: string[] = [];
      const failed: Array<{ input: string; error: string }> = [];

      for (const target of targets) {
        const studyId = extractStudyId(target.urlOrId);
        if (!studyId) {
          failed.push({ input: target.urlOrId, error: 'Invalid ID/URL' });
          continue;
        }

        if (body.skipExisting) {
          const exists = await StudyModel.exists({ studyId });
          if (exists) {
            skipped.push(studyId);
            continue;
          }
        }

        try {
          await importSingleStudy({
            urlOrId: studyId,
            category: body.category,
            level: body.level,
            defaultMode: body.defaultMode,
            title: target.title,
          });
          imported.push(studyId);
        } catch (err) {
          failed.push({
            input: studyId,
            error: err instanceof Error ? err.message : 'Import failed',
          });
        }
      }

      if (imported.length > 0) {
        clearServerCatalogCache();
      }

      res.json({
        ok: true,
        importedCount: imported.length,
        skippedCount: skipped.length,
        failedCount: failed.length,
        imported,
        skipped,
        failed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Batch import failed.';
      res.status(400).json({ error: message });
    }
  }
);

const FALLBACK_AUTHORS = [
  'lichess',
  'NoseKnowsAll',
  'chessbrah',
  'agadmator',
  'LichessStudy',
];

const CRON_TIME_BUDGET_MS = 18_000;
const MAX_CATALOG_PAGES = 120;

studiesRouter.all(
  '/admin/studies/auto-import',
  requireAdmin,
  async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const deadline = startedAt + CRON_TIME_BUDGET_MS;

    try {
      const rawLimit = Number(req.query.limit ?? req.body?.limit ?? 6);
      const limit = Math.min(10, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 6));
      let sort: 'popular' | 'hot' | 'newest' = 'popular';
      if (req.query.sort === 'hot' || req.query.sort === 'newest') {
        sort = req.query.sort;
      }

      let state = await SyncStateModel.findOne({ key: 'lichess-auto' });
      if (!state) {
        state = await SyncStateModel.create({
          key: 'lichess-auto',
          popularPage: 1,
          hotPage: 1,
          authorCursor: 0,
        });
      }

      const pageField: 'popularPage' | 'hotPage' = sort === 'hot' ? 'hotPage' : 'popularPage';
      let currentPage = (state.get(pageField) as number | undefined) || 1;
      let usedSource: 'catalog' | 'authors-api' = 'catalog';
      const candidateIds: Array<{ id: string; title?: string }> = [];

      for (
        let pTry = 0;
        pTry < 8 && candidateIds.length < limit && Date.now() < deadline - 7000;
        pTry++
      ) {
        let scraped: { ids: string[]; blockedByCloudflare: boolean };
        try {
          scraped = await scrapeLichessCatalogPage(sort, currentPage);
        } catch {
          usedSource = 'authors-api';
          break;
        }

        if (scraped.blockedByCloudflare) {
          usedSource = 'authors-api';
          break;
        }

        if (scraped.ids.length > 0) {
          const existingDocs = await StudyModel.find({ studyId: { $in: scraped.ids } })
            .select('studyId')
            .lean();
          const existingSet = new Set(existingDocs.map((d) => d.studyId));

          for (const id of scraped.ids) {
            if (!existingSet.has(id) && !candidateIds.some((c) => c.id === id)) {
              candidateIds.push({ id });
            }
          }
        }

        currentPage = currentPage >= MAX_CATALOG_PAGES ? 1 : currentPage + 1;
      }

      if (usedSource === 'authors-api' || candidateIds.length === 0) {
        usedSource = 'authors-api';
        const dbAuthors = await StudyModel.distinct('author');
        const cleanAuthors = Array.from(
          new Set([
            ...FALLBACK_AUTHORS,
            ...dbAuthors
              .filter((a): a is string => typeof a === 'string')
              .map((a) => a.replace(/^@/, '').trim())
              .filter((a) => /^[A-Za-z0-9_-]{2,30}$/.test(a) && a !== 'Lichess Community'),
          ])
        );

        if (cleanAuthors.length > 0) {
          for (
            let aTry = 0;
            aTry < 4 && candidateIds.length < limit && Date.now() < deadline - 7000;
            aTry++
          ) {
            const idx = (state.authorCursor || 0) % cleanAuthors.length;
            const author = cleanAuthors[idx];
            state.authorCursor = (idx + 1) % cleanAuthors.length;

            try {
              const list = await listUserStudiesFromLichess(author);
              const ids = list.map((s) => s.id);
              const existingDocs = await StudyModel.find({ studyId: { $in: ids } })
                .select('studyId')
                .lean();
              const existingSet = new Set(existingDocs.map((d) => d.studyId));

              for (const item of list) {
                if (
                  !existingSet.has(item.id) &&
                  !candidateIds.some((c) => c.id === item.id)
                ) {
                  candidateIds.push({ id: item.id, title: item.name });
                }
              }
            } catch {
            }
          }
        }
      }

      const imported: string[] = [];
      const failed: Array<{ id: string; error: string }> = [];

      for (const target of candidateIds) {
        if (imported.length >= limit) break;
        if (Date.now() >= deadline) break;

        try {
          await importSingleStudy({
            urlOrId: target.id,
            title: target.title,
            skipChapterModes: true,
          });
          imported.push(target.id);
        } catch (err) {
          failed.push({
            id: target.id,
            error: err instanceof Error ? err.message : 'Import failed',
          });
        }
      }

      state.set(pageField, currentPage);
      state.set('lastRunAt', new Date());
      await state.save();

      if (imported.length > 0) {
        clearServerCatalogCache();
      }

      res.json({
        ok: true,
        source: usedSource,
        nextPage: currentPage,
        elapsedMs: Date.now() - startedAt,
        importedCount: imported.length,
        failedCount: failed.length,
        imported,
        failed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Auto-import failed.';
      res.status(500).json({ ok: false, error: message });
    }
  }
);

// delete study from db
studiesRouter.delete('/admin/studies/:studyId', requireAdmin, async (req: Request, res: Response) => {
  try {
    const studyId = String(req.params.studyId ?? '').trim();
    const deleted = await StudyModel.findOneAndDelete({ studyId }).lean();
    if (!deleted) {
      res.status(404).json({ error: 'Study not found.' });
      return;
    }
    clearServerCatalogCache();
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete study.' });
  }
});