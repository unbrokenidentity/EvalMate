import type { OpeningCourse, OpeningCourseMeta } from '../types/openings';
import { STARTER_OPENING_COURSES } from '../types/starterCourses';

let indexCache: OpeningCourseMeta[] | null = null;
const courseCache = new Map<string, OpeningCourse>();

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

export async function loadOpeningsIndex(): Promise<OpeningCourseMeta[]> {
  if (indexCache) return indexCache;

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
          indexCache = Array.from(merged.values());
          return indexCache;
        }
      }
    }
  } catch {
  }

  indexCache = STARTER_OPENING_COURSES.map(toCourseMeta);
  return indexCache;
}

export async function loadOpeningCourse(courseId: string): Promise<OpeningCourse | null> {
  const cached = courseCache.get(courseId);
  if (cached) return cached;

  try {
    const res = await fetch(`/openings-db/${encodeURIComponent(courseId)}.json`);
    if (res.ok) {
      const text = await res.text();
      if (!text.trimStart().startsWith('<')) {
        const remote = JSON.parse(text) as OpeningCourse;
        if (remote && Array.isArray(remote.sections)) {
          courseCache.set(courseId, remote);
          return remote;
        }
      }
    }
  } catch {
  }

  const starter = STARTER_OPENING_COURSES.find((c) => c.id === courseId) ?? null;
  if (starter) {
    courseCache.set(courseId, starter);
  }
  return starter;
}