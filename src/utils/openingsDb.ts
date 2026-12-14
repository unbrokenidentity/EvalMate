import { getLanguage, type AppLanguage } from '../i18n/locales';
import type { LearnCheckpoint } from '../types/chess';
import type {
  OpeningCourse,
  OpeningCourseMeta,
  OpeningIntroSlide,
  OpeningLine,
  OpeningMoveStep,
  OpeningSection,
} from '../types/openings';
import { STARTER_OPENING_COURSES } from '../types/starterCourses';

type Dict = Record<string, string>;

let rawIndexCache: OpeningCourseMeta[] | null = null;
const rawCourseCache = new Map<string, OpeningCourse>();

const commonDictCache = new Map<AppLanguage, Dict>();
const courseDictCache = new Map<string, Dict>();

function toCourseMeta(course: OpeningCourse): OpeningCourseMeta {
  return {
    id: course.id,
    title: course.title,
    eco: course.eco,
    side: course.side,
    category: course.category,
    description: course.description,
    previewFen: course.previewFen,
    previewLastMove: course.previewLastMove,
    linesCount: course.linesCount,
  };
}

async function fetchJsonDict(url: string): Promise<Dict> {
  try {
    const res = await fetch(url);
    if (!res.ok) return {};
    const text = await res.text();
    if (!text.trim() || text.trimStart().startsWith('<')) return {};
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Dict) : {};
  } catch {
    return {};
  }
}

async function loadCommonDict(lang: AppLanguage): Promise<Dict> {
  if (lang === 'en') return {};
  const cached = commonDictCache.get(lang);
  if (cached) return cached;

  const dict = await fetchJsonDict(`/openings-db/i18n/common.${lang}.json`);
  commonDictCache.set(lang, dict);
  return dict;
}

async function loadCourseDict(courseId: string, lang: AppLanguage): Promise<Dict> {
  if (lang === 'en') return {};
  const key = `${lang}:${courseId}`;
  const cached = courseDictCache.get(key);
  if (cached) return cached;

  const [common, specific] = await Promise.all([
    loadCommonDict(lang),
    fetchJsonDict(`/openings-db/i18n/${lang}/${encodeURIComponent(courseId)}.json`),
  ]);

  const merged = { ...common, ...specific };
  courseDictCache.set(key, merged);
  return merged;
}

function trText(text: string, dict: Dict): string {
  return dict[text] ?? text;
}

function localizeSlides(
  slides: OpeningIntroSlide[] | undefined,
  dict: Dict
): OpeningIntroSlide[] | undefined {
  return slides?.map((slide) => ({
    ...slide,
    text: trText(slide.text, dict),
  }));
}

function localizeCheckpoint(
  checkpoint: LearnCheckpoint | undefined,
  dict: Dict
): LearnCheckpoint | undefined {
  if (!checkpoint) return undefined;
  return {
    ...checkpoint,
    question: trText(checkpoint.question, dict),
    options: checkpoint.options.map((opt) => ({
      ...opt,
      label: trText(opt.label, dict),
      feedback: trText(opt.feedback, dict),
    })),
  };
}

function localizeStep(step: OpeningMoveStep, dict: Dict): OpeningMoveStep {
  return {
    ...step,
    note: step.note ? trText(step.note, dict) : step.note,
    mistakeNotes: step.mistakeNotes
      ? Object.fromEntries(
          Object.entries(step.mistakeNotes).map(([uci, msg]) => [uci, trText(msg, dict)])
        )
      : undefined,
  };
}

function localizeLine(line: OpeningLine, dict: Dict): OpeningLine {
  return {
    ...line,
    title: trText(line.title, dict),
    idea: line.idea ? trText(line.idea, dict) : line.idea,
    checkpoint: localizeCheckpoint(line.checkpoint, dict),
    setupNotes: line.setupNotes?.map((note) => (note ? trText(note, dict) : note)),
    steps: line.steps.map((step) => localizeStep(step, dict)),
  };
}

function localizeSection(section: OpeningSection, dict: Dict): OpeningSection {
  return {
    ...section,
    title: trText(section.title, dict),
    description: trText(section.description, dict),
    lines: section.lines.map((line) => localizeLine(line, dict)),
  };
}

function localizeCourseMeta(meta: OpeningCourseMeta, dict: Dict): OpeningCourseMeta {
  return {
    ...meta,
    title: trText(meta.title, dict),
    description: trText(meta.description, dict),
    ideas: meta.ideas?.map((idea) => trText(idea, dict)),
    introSlides: localizeSlides(meta.introSlides, dict),
  };
}

function localizeCourse(course: OpeningCourse, dict: Dict): OpeningCourse {
  return {
    ...localizeCourseMeta(course, dict),
    sections: course.sections.map((section) => localizeSection(section, dict)),
  };
}

export async function loadOpeningsIndex(
  lang: AppLanguage = getLanguage()
): Promise<OpeningCourseMeta[]> {
  if (!rawIndexCache) {
    try {
      const res = await fetch('/openings-db/index.json');
      if (res.ok) {
        const text = await res.text();
        if (!text.trimStart().startsWith('<')) {
          const remote = JSON.parse(text) as OpeningCourseMeta[];
          if (Array.isArray(remote) && remote.length > 0) {
            const merged = new Map<string, OpeningCourseMeta>();
            for (const starter of STARTER_OPENING_COURSES) {
              merged.set(starter.id, toCourseMeta(starter));
            }
            for (const item of remote) {
              merged.set(item.id, item);
            }
            rawIndexCache = Array.from(merged.values());
          }
        }
      }
    } catch {
    }

    if (!rawIndexCache) {
      rawIndexCache = STARTER_OPENING_COURSES.map(toCourseMeta);
    }
  }

  if (lang === 'en') return rawIndexCache;

  const [common, indexDict] = await Promise.all([
    loadCommonDict(lang),
    fetchJsonDict(`/openings-db/i18n/index.${lang}.json`),
  ]);

  return rawIndexCache.map((meta) => {
    const loadedCourseDict = courseDictCache.get(`${lang}:${meta.id}`);
    const dict = loadedCourseDict
      ? { ...common, ...indexDict, ...loadedCourseDict }
      : { ...common, ...indexDict };
    return localizeCourseMeta(meta, dict);
  });
}

export async function loadOpeningCourse(
  courseId: string,
  lang: AppLanguage = getLanguage()
): Promise<OpeningCourse | null> {
  let raw = rawCourseCache.get(courseId) ?? null;

  if (!raw) {
    try {
      const res = await fetch(`/openings-db/${encodeURIComponent(courseId)}.json`);
      if (res.ok) {
        const text = await res.text();
        if (!text.trimStart().startsWith('<')) {
          const remote = JSON.parse(text) as OpeningCourse;
          if (remote && Array.isArray(remote.sections)) {
            raw = remote;
            rawCourseCache.set(courseId, remote);
          }
        }
      }
    } catch {
    }
  }

  if (!raw) {
    raw = STARTER_OPENING_COURSES.find((c) => c.id === courseId) ?? null;
    if (raw) rawCourseCache.set(courseId, raw);
  }

  if (!raw) return null;
  if (lang === 'en') return raw;

  const dict = await loadCourseDict(courseId, lang);
  return localizeCourse(raw, dict);
}