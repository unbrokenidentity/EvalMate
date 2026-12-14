import { LEARN_LESSONS } from '../../lessons';
import type {
  LearnLesson,
  LearnLevel,
  LearnPracticeLevel,
  LearnTheoryLevel,
} from '../../types/chess';
import type { AppLanguage } from '../locales';
import { esLessons } from './es';
import { ruLessons } from './ru';

export interface LessonStepTranslation {
  prompt?: string;
  wrongHint?: string;
  mistakeDemos?: Record<string, string>;
}

export interface TheoryLevelTranslation {
  title?: string;
  subtitle?: string;
  introText?: string;
  antiExample?: {
    label?: string;
    explanation?: string;
  };
  checkpoint?: {
    question?: string;
    options?: Array<{ label?: string; feedback?: string }>;
  };
  steps?: LessonStepTranslation[];
}

export interface PracticeLevelTranslation {
  title?: string;
  subtitle?: string;
  objectiveText?: string;
  failureHint?: string;
  successText?: string;
}

export type LevelTranslation = TheoryLevelTranslation | PracticeLevelTranslation;

export interface LessonTranslation {
  title?: string;
  subtitle?: string;
  badge?: string;
  goalLabel?: string;
  summary?: string;
  levels?: Record<string, LevelTranslation>;
}

export type LessonTranslationMap = Record<string, LessonTranslation>;

const LESSON_TRANSLATIONS: Record<Exclude<AppLanguage, 'en'>, LessonTranslationMap> = {
  ru: ruLessons,
  es: esLessons,
};

function localizeTheoryLevel(
  level: LearnTheoryLevel,
  trLevel: TheoryLevelTranslation
): LearnTheoryLevel {
  const antiExample = level.antiExample
    ? {
        ...level.antiExample,
        label: trLevel.antiExample?.label ?? level.antiExample.label,
        explanation: trLevel.antiExample?.explanation ?? level.antiExample.explanation,
      }
    : undefined;

  const checkpoint = level.checkpoint
    ? {
        ...level.checkpoint,
        question: trLevel.checkpoint?.question ?? level.checkpoint.question,
        options: level.checkpoint.options.map((opt, idx) => {
          const trOpt = trLevel.checkpoint?.options?.[idx];
          return {
            ...opt,
            label: trOpt?.label ?? opt.label,
            feedback: trOpt?.feedback ?? opt.feedback,
          };
        }),
      }
    : undefined;

  const steps = level.steps.map((step, idx) => {
    const trStep = trLevel.steps?.[idx];
    if (!trStep) return step;

    const mistakeDemos = step.mistakeDemos
      ? Object.fromEntries(
          Object.entries(step.mistakeDemos).map(([uci, demo]) => [
            uci,
            {
              ...demo,
              message: trStep.mistakeDemos?.[uci] ?? demo.message,
            },
          ])
        )
      : undefined;

    return {
      ...step,
      prompt: trStep.prompt ?? step.prompt,
      wrongHint: trStep.wrongHint ?? step.wrongHint,
      mistakeDemos,
    };
  });

  return {
    ...level,
    title: trLevel.title ?? level.title,
    subtitle: trLevel.subtitle ?? level.subtitle,
    introText: trLevel.introText ?? level.introText,
    antiExample,
    checkpoint,
    steps,
  };
}

function localizePracticeLevel(
  level: LearnPracticeLevel,
  trLevel: PracticeLevelTranslation
): LearnPracticeLevel {
  return {
    ...level,
    title: trLevel.title ?? level.title,
    subtitle: trLevel.subtitle ?? level.subtitle,
    objectiveText: trLevel.objectiveText ?? level.objectiveText,
    failureHint: trLevel.failureHint ?? level.failureHint,
    successText: trLevel.successText ?? level.successText,
  };
}

function localizeLevel(level: LearnLevel, trLevel?: LevelTranslation): LearnLevel {
  if (!trLevel) return level;
  if (level.kind === 'theory') {
    return localizeTheoryLevel(level, trLevel as TheoryLevelTranslation);
  }
  return localizePracticeLevel(level, trLevel as PracticeLevelTranslation);
}

export function getLocalizedLessons(lang: AppLanguage): LearnLesson[] {
  if (lang === 'en') return LEARN_LESSONS;
  const map = LESSON_TRANSLATIONS[lang];
  return LEARN_LESSONS.map((lesson) => {
    const trLesson = map[lesson.id];
    if (!trLesson) return lesson;
    return {
      ...lesson,
      title: trLesson.title ?? lesson.title,
      subtitle: trLesson.subtitle ?? lesson.subtitle,
      badge: trLesson.badge ?? lesson.badge,
      goalLabel: trLesson.goalLabel ?? lesson.goalLabel,
      summary: trLesson.summary ?? lesson.summary,
      levels: lesson.levels.map((lv) => localizeLevel(lv, trLesson.levels?.[lv.id])),
    };
  });
}