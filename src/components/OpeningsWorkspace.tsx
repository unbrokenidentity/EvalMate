import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  Compass,
  Ellipsis,
  GitBranch,
  Lightbulb,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import type { useStockfish } from '../hooks/useStockfish';
import { useOpeningProgress, formatNextReview } from '../hooks/useOpeningProgress';
import { BOARD_THEMES, type BoardShape } from '../types/chess';
import { OFF_BOOK_PRINCIPLES } from '../utils/offBookPrinciples';
import { Modal } from './Modal';
import { OpeningOffBookTrainer } from './OpeningOffBookTrainer';
import type {
  OpeningCourse,
  OpeningCourseMeta,
  OpeningIntroSlide,
  OpeningLine,
  OpeningMoveStep,
  OpeningSide,
} from '../types/openings';
import { loadOpeningCourse, loadOpeningsIndex } from '../utils/openingsDb';
import { collectCourseFenSet, getEssentialLines } from '../utils/openingTree';
import { OpeningPreviewCard } from './OpeningPreviewCard';
import { OpeningTrainer, type CourseIntroConfig, type TrainerQueueItem } from './OpeningTrainer';
import { OpeningTreeTrainer } from './OpeningTreeTrainer';
import { tr, useI18n } from '../i18n/locales';

const FILES = 'abcdefgh';

type ActiveTrainerSession =
  | {
      kind: 'lines';
      title: string;
      items: TrainerQueueItem[];
      courseIntro: CourseIntroConfig | null;
      knownCourseFens?: Set<string>;
      scope: 'full' | 'main' | 'subset';
      courseLinesTotal?: number;
    }
  | {
      kind: 'tree';
      title: string;
      course: OpeningCourse;
      lines: OpeningLine[];
    }
  | {
      kind: 'offbook';
      title: string;
      course: OpeningCourse;
    };

function parseUciMove(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
  };
}

function collectLinePrefixSignatures(
  scopeKey: string,
  line: OpeningLine,
  covered: Set<string>
): void {
  const allUcis = [
    ...(line.setupMoves ?? []),
    ...line.steps.map((step) => step.uci),
  ];
  for (let i = 0; i < allUcis.length; i++) {
    covered.add(`${scopeKey}:${allUcis.slice(0, i + 1).join(' ')}`);
  }
}

function trimLineWithCovered(
  scopeKey: string,
  line: OpeningLine,
  covered: Set<string>
): OpeningLine {
  if (line.steps.length === 0) return line;

  const running = [...(line.setupMoves ?? [])];
  let matchedCount = 0;

  for (let i = 0; i < line.steps.length; i++) {
    running.push(line.steps[i].uci);
    if (!covered.has(`${scopeKey}:${running.join(' ')}`)) {
      break;
    }
    matchedCount = i + 1;
  }

  const playerIndices: number[] = [];
  for (let i = 0; i < line.steps.length; i++) {
    if (line.steps[i].actor === 'player') {
      playerIndices.push(i);
    }
  }

  if (playerIndices.length === 0) return line;

  const minRemainingPlayerMoves = Math.min(2, playerIndices.length);
  const maxAllowedStartIdx = playerIndices[playerIndices.length - minRemainingPlayerMoves];

  let splitIdx = matchedCount;
  if (splitIdx > maxAllowedStartIdx) {
    splitIdx =
      maxAllowedStartIdx > 0 && line.steps[maxAllowedStartIdx - 1].actor === 'opponent'
        ? maxAllowedStartIdx - 1
        : maxAllowedStartIdx;
  }

  if (splitIdx <= 0) return line;

  const baseSetupNotes: Array<string | undefined> =
    line.setupNotes ?? new Array(line.setupMoves?.length ?? 0).fill(undefined);

  return {
    ...line,
    setupMoves: [
      ...(line.setupMoves ?? []),
      ...line.steps.slice(0, splitIdx).map((step) => step.uci),
    ],
    setupNotes: [
      ...baseSetupNotes,
      ...line.steps.slice(0, splitIdx).map((step) => step.note),
    ],
    steps: line.steps.slice(splitIdx),
  };
}

function applySharedPrefixSkip(
  items: TrainerQueueItem[],
  preCoveredByScope: Map<string, OpeningLine[]> = new Map()
): TrainerQueueItem[] {
  const covered = new Set<string>();

  for (const [scopeKey, lines] of preCoveredByScope.entries()) {
    for (const line of lines) {
      collectLinePrefixSignatures(scopeKey, line, covered);
    }
  }

  return items.map((item) => {
    const scopeKey = `${item.courseId}:${item.side}`;
    const trimmedLine = trimLineWithCovered(scopeKey, item.line, covered);
    collectLinePrefixSignatures(scopeKey, item.line, covered);
    return trimmedLine === item.line ? item : { ...item, line: trimmedLine };
  });
}

function extractFallbackRootMoves(course: OpeningCourse): string[] {
  const allLines = course.sections.flatMap((s) => s.lines);
  if (allLines.length === 0) return [];
  const moveLists = allLines.map((line) => [
    ...(line.setupMoves ?? []),
    ...line.steps.map((s) => s.uci),
  ]);
  const first = moveLists[0];
  let commonLen = 0;
  for (let i = 0; i < first.length && i < 6; i++) {
    if (moveLists.every((list) => list[i] === first[i])) {
      commonLen = i + 1;
    } else {
      break;
    }
  }
  if (commonLen === 0) return [];
  const chess = new Chess();
  let lastPlayerLen = 0;
  for (let i = 0; i < commonLen; i++) {
    const turn = chess.turn();
    try {
      const uci = first[i];
      chess.move(parseUciMove(uci));
      if (turn === course.side) {
        lastPlayerLen = i + 1;
      }
    } catch {
      break;
    }
  }
  return first.slice(0, lastPlayerLen);
}

function buildCoreMoveSlides(course: OpeningCourse, rootMoves: string[]): OpeningIntroSlide[] {
  if (rootMoves.length === 0) return [];
  const noteMap = new Map<string, OpeningMoveStep>();
  for (const section of course.sections) {
    for (const line of section.lines) {
      for (const step of line.steps) {
        const key = `${step.uci}|${step.fenAfter}`;
        if (!noteMap.has(key) && step.note) {
          noteMap.set(key, step);
        }
      }
    }
  }

  const chess = new Chess();
  const slides: OpeningIntroSlide[] = [];

  for (const uci of rootMoves) {
    const turn = chess.turn();
    const moveNum = chess.moveNumber();
    try {
      const mv = chess.move(parseUciMove(uci));
      const fenAfter = chess.fen();
      const matched = noteMap.get(`${uci}|${fenAfter}`);
      const label = `${moveNum}${turn === 'w' ? '.' : '...'} ${mv.san}`;
      const isPlayer = turn === course.side;
      slides.push({
        text: matched?.note
          ? tr('Core move {label}: {note}', { label, note: matched.note })
          : tr('Core move {label}.', { label }),
        fen: fenAfter,
        lastMove: { from: mv.from, to: mv.to },
        shapes: [{ orig: mv.from, dest: mv.to, brush: isPlayer ? 'green' : 'blue' }],
      });
    } catch {
      break;
    }
  }

  return slides;
}

function buildRootEndState(rootMoves: string[]): {
  fen: string;
  lastMove?: { from: string; to: string };
} {
  const chess = new Chess();
  let lastMove: { from: string; to: string } | undefined;

  for (const uci of rootMoves) {
    try {
      const mv = chess.move(parseUciMove(uci));
      lastMove = { from: mv.from, to: mv.to };
    } catch {
      break;
    }
  }

  return {
    fen: chess.fen(),
    lastMove,
  };
}

function collectNextMoveShape(
  fen: string,
  line: OpeningLine | undefined,
  rootCount: number,
  sideFilter: 'player' | 'opponent',
  courseSide: OpeningSide,
  brush: BoardShape['brush']
): BoardShape[] {
  if (!line) return [];
  const ucis = [...(line.setupMoves ?? []), ...line.steps.map((s) => s.uci)];
  const nextUci = ucis[rootCount];
  if (!nextUci) return [];

  const chess = new Chess(fen);
  const expectedTurn = sideFilter === 'player' ? courseSide : courseSide === 'w' ? 'b' : 'w';
  if (chess.turn() !== expectedTurn) return [];

  try {
    const mv = chess.move(parseUciMove(nextUci));
    return [{ orig: mv.from, dest: mv.to, brush }];
  } catch {
    return [];
  }
}

function collectDeviationShowcase(
  course: OpeningCourse,
  rootCount: number
): {
  fen: string;
  lastMove?: { from: string; to: string };
  shapes: BoardShape[];
} | null {
  const mainLine = course.sections[0]?.lines[0];
  const altLine = course.sections[1]?.lines[0] ?? course.sections[0]?.lines[1];
  if (!altLine) return null;

  const mainUcis = mainLine
    ? [...(mainLine.setupMoves ?? []), ...mainLine.steps.map((s) => s.uci)]
    : [];
  const altUcis = [...(altLine.setupMoves ?? []), ...altLine.steps.map((s) => s.uci)];
  if (altUcis.length === 0) return null;

  const oppParity = course.side === 'w' ? 1 : 0;
  let divergeIdx = -1;

  for (let i = rootCount; i < altUcis.length; i++) {
    if (altUcis[i] !== mainUcis[i]) {
      if (divergeIdx === -1) divergeIdx = i;
      if (i % 2 === oppParity) {
        divergeIdx = i;
        break;
      }
    }
  }

  if (divergeIdx < 0) {
    divergeIdx = Math.min(rootCount, altUcis.length - 1);
  }

  const chess = new Chess();
  let lastMove: { from: string; to: string } | undefined;

  for (let i = 0; i <= divergeIdx; i++) {
    try {
      const mv = chess.move(parseUciMove(altUcis[i]));
      lastMove = { from: mv.from, to: mv.to };
    } catch {
      return null;
    }
  }

  const shapes: BoardShape[] = [];
  const replyUci = altUcis[divergeIdx + 1];
  if (replyUci && chess.turn() === course.side) {
    try {
      const replyMv = chess.move(parseUciMove(replyUci));
      shapes.push({ orig: replyMv.from, dest: replyMv.to, brush: 'green' });
      chess.undo();
    } catch {
      // ignore invalid reply
    }
  }

  return {
    fen: chess.fen(),
    lastMove,
    shapes,
  };
}

function buildCourseIntroConfig(course: OpeningCourse): CourseIntroConfig | null {
  if (course.introSlides && course.introSlides.length > 0) {
    return {
      courseId: course.id,
      courseTitle: course.title,
      side: course.side,
      previewFen: course.previewFen,
      previewLastMove: course.previewLastMove,
      slides: course.introSlides,
    };
  }

  const rootMoves =
    course.rootMoves && course.rootMoves.length > 0
      ? course.rootMoves
      : extractFallbackRootMoves(course);

  const startFen = new Chess().fen();
  const moveSlides = buildCoreMoveSlides(course, rootMoves);
  const rootEndState = buildRootEndState(rootMoves);
  const ideaTexts = course.ideas && course.ideas.length > 0 ? course.ideas : [course.description];

  const mainLine = course.sections[0]?.lines[0];
  const playerNextShapes = collectNextMoveShape(
    rootEndState.fen,
    mainLine,
    rootMoves.length,
    'player',
    course.side,
    'green'
  );
  const opponentNextShapes = collectNextMoveShape(
    rootEndState.fen,
    mainLine,
    rootMoves.length,
    'opponent',
    course.side,
    'red'
  );
  const deviationShowcase = collectDeviationShowcase(course, rootMoves.length);

  const ideaSlides: OpeningIntroSlide[] = ideaTexts.map((text, idx) => {
    if (idx === 0) {
      return {
        text,
        fen: rootEndState.fen,
        lastMove: rootEndState.lastMove,
        shapes: playerNextShapes,
      };
    }
    if (idx === 1) {
      return {
        text,
        fen: rootEndState.fen,
        lastMove: rootEndState.lastMove,
        shapes: opponentNextShapes,
      };
    }
    if (idx === 2 && deviationShowcase) {
      return {
        text,
        fen: deviationShowcase.fen,
        lastMove: deviationShowcase.lastMove,
        shapes: deviationShowcase.shapes,
      };
    }
    return {
      text,
      fen: rootEndState.fen,
      lastMove: rootEndState.lastMove,
      shapes: [],
    };
  });

  const slides: OpeningIntroSlide[] = [
    {
      text: tr(
        "Welcome! Today you'll learn the {title} ({eco}). Let's walk through its signature moves, piece placement, and main plans.",
        { title: course.title, eco: course.eco }
      ),
      fen: startFen,
    },
    ...moveSlides,
    ...ideaSlides,
    {
      text: tr(
        "You now know the core setup and plans of the {title}. Let's practice the lines step by step!",
        { title: course.title }
      ),
      fen: course.previewFen,
      lastMove: course.previewLastMove,
      shapes: [],
    },
  ];

  return {
    courseId: course.id,
    courseTitle: course.title,
    side: course.side,
    previewFen: course.previewFen,
    previewLastMove: course.previewLastMove,
    slides,
  };
}

export function OpeningsWorkspace({
  settings,
  engine,
  isEngineReady,
  routeCourseId = null,
  routeTarget = null,
  onOpeningsRouteChange,
  onGoBack,
  onTrainerActiveChange,
  onPlayVsBot,
}: OpeningsWorkspaceProps) {
  const { t, lang } = useI18n();
  const {
    progress,
    getLineProgress,
    getCourseStats,
    getTotalDueCount,
    recordLineReview,
    isIntroCompleted,
    markIntroCompleted,
    pruneCourseLines,
  } = useOpeningProgress();

  const [coursesIndex, setCoursesIndex] = useState<OpeningCourseMeta[]>([]);
  const [isLoadingIndex, setIsLoadingIndex] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSide, setExpandedSide] = useState<'w' | 'b' | 'gambit' | null>(null);

  const [activeCourse, setActiveCourse] = useState<OpeningCourse | null>(null);
  const [isLoadingCourse, setIsLoadingCourse] = useState(false);
  const [trainerSession, setTrainerSession] = useState<ActiveTrainerSession | null>(null);

  const boardTheme =
    BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  const activeSessionKeyRef = useRef<string | null>(null);
  const [isStartingReview, setIsStartingReview] = useState(false);
  const [skipRepeatedMoves, setSkipRepeatedMoves] = useState(true);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [ideasOpenCourseId, setIdeasOpenCourseId] = useState<string | null>(null);
  const [isCourseMenuOpen, setIsCourseMenuOpen] = useState(false);

  const prunedCoursesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (isLoadingIndex || coursesIndex.length === 0) return;

    const indexIds = new Set(coursesIndex.map((c) => c.id));
    const practicedCourseIds = new Set<string>();

    for (const key of Object.keys(progress.lines)) {
      const courseId = key.split(':')[0];
      if (indexIds.has(courseId) && !prunedCoursesRef.current.has(courseId)) {
        practicedCourseIds.add(courseId);
      }
    }

    if (practicedCourseIds.size === 0) return;

    for (const courseId of practicedCourseIds) {
      prunedCoursesRef.current.add(courseId);
      void loadOpeningCourse(courseId, lang).then((course) => {
        if (!course) return;
        const validIds = new Set(
          course.sections.flatMap((s) => s.lines.map((l) => l.id))
        );
        pruneCourseLines(course.id, validIds);
      });
    }
  }, [coursesIndex, isLoadingIndex, lang, progress.lines, pruneCourseLines]);

  useEffect(() => {
    if (!activeCourse) return;
    prunedCoursesRef.current.add(activeCourse.id);
    const validIds = new Set(
      activeCourse.sections.flatMap((s) => s.lines.map((l) => l.id))
    );
    pruneCourseLines(activeCourse.id, validIds);
  }, [activeCourse, pruneCourseLines]);

  const buildCourseTrainingSession = useCallback(
    (course: OpeningCourse, target: string): ActiveTrainerSession | null => {
      if (target === 'intro') {
        return {
          kind: 'lines',
          title: t('Overview: {title}', { title: t(course.title) }),
          items: [],
          courseIntro: buildCourseIntroConfig(course),
          scope: 'subset',
        };
      }

      if (target === 'offbook') {
        return {
          kind: 'offbook',
          title: t('Off-Book: {title}', { title: t(course.title) }),
          course,
        };
      }

      if (target === 'tree') {
        const learned = course.sections
          .flatMap((s) => s.lines)
          .filter((l) => getLineProgress(course.id, l.id) !== null);
        if (learned.length === 0) return null;
        return {
          kind: 'tree',
          title: t('Spar Learned: {title}', { title: t(course.title) }),
          course,
          lines: learned,
        };
      }

      if (target === 'tree-all') {
        const all = course.sections.flatMap((s) => s.lines);
        if (all.length === 0) return null;
        return {
          kind: 'tree',
          title: t('Spar Tree: {title}', { title: t(course.title) }),
          course,
          lines: all,
        };
      }

      const items: TrainerQueueItem[] = [];
      const now = Date.now();
      let title = t(course.title);
      let seedFromProgress = false;
      let sessionScope: 'full' | 'main' | 'subset' = 'subset';
      let courseLinesTotal: number | undefined;
      const knownCourseFens = collectCourseFenSet(course);

      const courseIntro =
        (target === 'learn' || target === 'essentials') && !isIntroCompleted(course.id)
          ? buildCourseIntroConfig(course)
          : null;

      if (target === 'essentials') {
        title = t('Essentials: {title}', { title: t(course.title) });
        seedFromProgress = true;
        const essentialLines = getEssentialLines(course);
        const allCourseLines = course.sections.flatMap((s) => s.lines);
        const essentialIds = new Set(essentialLines.map((l) => l.id));
        sessionScope = allCourseLines.every((l) => essentialIds.has(l.id)) ? 'full' : 'main';
        courseLinesTotal = allCourseLines.length;
        for (const line of essentialLines) {
          if (!getLineProgress(course.id, line.id)) {
            items.push({
              courseId: course.id,
              courseTitle: course.title,
              side: course.side,
              line,
              startMode: 'guided',
            });
          }
        }
      } else if (target === 'learn') {
        title = t('Learn: {title}', { title: t(course.title) });
        seedFromProgress = true;
        sessionScope = 'full';
        courseLinesTotal = course.sections.flatMap((s) => s.lines).length;
        for (const section of course.sections) {
          for (const line of section.lines) {
            if (!getLineProgress(course.id, line.id)) {
              items.push({
                courseId: course.id,
                courseTitle: course.title,
                side: course.side,
                line,
                startMode: 'guided',
              });
            }
          }
        }
      } else if (target === 'due') {
        title = t('Review Due: {title}', { title: t(course.title) });
        for (const section of course.sections) {
          for (const line of section.lines) {
            const prog = getLineProgress(course.id, line.id);
            if (prog && prog.nextReviewAt <= now) {
              items.push({
                courseId: course.id,
                courseTitle: course.title,
                side: course.side,
                line,
                startMode: 'drill',
              });
            }
          }
        }
      } else if (target === 'mistakes') {
        title = t('Mistakes: {title}', { title: t(course.title) });
        for (const section of course.sections) {
          for (const line of section.lines) {
            const prog = getLineProgress(course.id, line.id);
            if (prog && prog.mistakesCount > 0) {
              items.push({
                courseId: course.id,
                courseTitle: course.title,
                side: course.side,
                line,
                startMode: 'drill',
              });
            }
          }
        }
      } else if (target === 'all') {
        title = t('Drill All: {title}', { title: t(course.title) });
        sessionScope = 'full';
        courseLinesTotal = course.sections.flatMap((s) => s.lines).length;
        for (const section of course.sections) {
          for (const line of section.lines) {
            items.push({
              courseId: course.id,
              courseTitle: course.title,
              side: course.side,
              line,
              startMode: 'drill',
            });
          }
        }
      } else if (target.startsWith('section:')) {
        const sectionId = target.slice('section:'.length);
        const section = course.sections.find((s) => s.id === sectionId);
        if (!section) return null;
        title = t('Train: {title}', { title: t(section.title) });
        seedFromProgress = true;
        for (const line of section.lines) {
          const prog = getLineProgress(course.id, line.id);
          items.push({
            courseId: course.id,
            courseTitle: course.title,
            side: course.side,
            line,
            startMode: prog ? 'drill' : 'guided',
          });
        }
      } else if (target.startsWith('line:')) {
        const lineId = target.slice('line:'.length);
        const line = course.sections.flatMap((s) => s.lines).find((l) => l.id === lineId);
        if (!line) return null;
        title = t('Train Line');
        const prog = getLineProgress(course.id, lineId);
        items.push({
          courseId: course.id,
          courseTitle: course.title,
          side: course.side,
          line,
          startMode: prog ? 'drill' : 'guided',
        });
        if (items.length === 0) return null;
        return {
          kind: 'lines',
          title,
          items,
          courseIntro: null,
          knownCourseFens,
          scope: sessionScope,
          courseLinesTotal,
        };
      } else {
        return null;
      }

      if (items.length === 0) {
        return null;
      }

      if (!skipRepeatedMoves) {
        return {
          kind: 'lines',
          title,
          items,
          courseIntro,
          knownCourseFens,
          scope: sessionScope,
          courseLinesTotal,
        };
      }

      const preCovered = new Map<string, OpeningLine[]>();
      if (seedFromProgress) {
        const queuedIds = new Set(items.map((item) => item.line.id));
        const learnedLines: OpeningLine[] = [];
        for (const section of course.sections) {
          for (const line of section.lines) {
            if (!queuedIds.has(line.id) && getLineProgress(course.id, line.id) !== null) {
              learnedLines.push(line);
            }
          }
        }
        if (learnedLines.length > 0) {
          preCovered.set(`${course.id}:${course.side}`, learnedLines);
        }
      }

      return {
        kind: 'lines',
        title,
        items: applySharedPrefixSkip(items, preCovered),
        courseIntro,
        knownCourseFens,
        scope: sessionScope,
        courseLinesTotal,
      };
    },
    [getLineProgress, isIntroCompleted, skipRepeatedMoves]
  );

  const startCourseTraining = (target: string) => {
    if (!activeCourse) return;
    const session = buildCourseTrainingSession(activeCourse, target);
    if (!session) return;
    activeSessionKeyRef.current = `${activeCourse.id}::${target}`;
    setTrainerSession(session);
    onOpeningsRouteChange?.(activeCourse.id, target);
  };

  const startDailyReview = useCallback(async () => {
    if (isStartingReview) return;
    setIsStartingReview(true);
    try {
      const now = Date.now();
      const coursesWithDue = coursesIndex.filter(
        (c) => getCourseStats(c.id, c.linesCount).dueCount > 0
      );
      const loaded = await Promise.all(coursesWithDue.map((c) => loadOpeningCourse(c.id, lang)));
      const items: TrainerQueueItem[] = [];
      for (const course of loaded) {
        if (!course) continue;
        const validIds = new Set(
          course.sections.flatMap((s) => s.lines.map((l) => l.id))
        );
        pruneCourseLines(course.id, validIds);
        for (const section of course.sections) {
          for (const line of section.lines) {
            const prog = getLineProgress(course.id, line.id);
            if (prog && prog.nextReviewAt <= now) {
              items.push({
                courseId: course.id,
                courseTitle: course.title,
                side: course.side,
                line,
                startMode: 'drill',
              });
            }
          }
        }
      }
      if (items.length === 0) {
        if (routeCourseId === 'review') {
          onOpeningsRouteChange?.(null);
        }
        return;
      }
      activeSessionKeyRef.current = 'review::due';
      setTrainerSession({
        kind: 'lines',
        title: t('Daily Review'),
        items: applySharedPrefixSkip(items),
        courseIntro: null,
        scope: 'subset',
      });
      onOpeningsRouteChange?.('review', 'due');
    } finally {
      setIsStartingReview(false);
    }
  }, [
    coursesIndex,
    getCourseStats,
    getLineProgress,
    isStartingReview,
    onOpeningsRouteChange,
    lang,
    pruneCourseLines,
    routeCourseId,
    t,
  ]);

  useEffect(() => {
    let active = true;
    void loadOpeningsIndex(lang).then((list) => {
      if (!active) return;
      setCoursesIndex(list);
      setIsLoadingIndex(false);
    });
    return () => {
      active = false;
    };
  }, [lang]);

  useEffect(() => {
    if (!routeCourseId || routeCourseId === 'review') {
      setActiveCourse(null);
      setIsLoadingCourse(false);
      return;
    }

    let active = true;
    setIsLoadingCourse(true);
    void loadOpeningCourse(routeCourseId, lang).then((course) => {
      if (!active) return;
      setActiveCourse(course);
      setIsLoadingCourse(false);
    });
    return () => {
      active = false;
    };
  }, [routeCourseId, lang]);

  useEffect(() => {
    onTrainerActiveChange?.(trainerSession !== null);
    return () => onTrainerActiveChange?.(false);
  }, [onTrainerActiveChange, trainerSession]);

  useEffect(() => {
    if (!routeCourseId || !routeTarget) {
      activeSessionKeyRef.current = null;
      if (trainerSession !== null) setTrainerSession(null);
      return;
    }

    const sessionKey = `${routeCourseId}::${routeTarget}`;
    if (activeSessionKeyRef.current === sessionKey && trainerSession !== null) {
      return;
    }

    if (routeCourseId === 'review') {
      if (!isLoadingIndex && coursesIndex.length > 0) {
        void startDailyReview();
      }
      return;
    }

    if (activeCourse && activeCourse.id === routeCourseId) {
      const session = buildCourseTrainingSession(activeCourse, routeTarget);
      if (session) {
        activeSessionKeyRef.current = sessionKey;
        setTrainerSession(session);
      } else {
        onOpeningsRouteChange?.(activeCourse.id, null);
      }
    }
  }, [
    activeCourse,
    buildCourseTrainingSession,
    coursesIndex.length,
    isLoadingIndex,
    routeCourseId,
    routeTarget,
    startDailyReview,
    trainerSession,
  ]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return coursesIndex;
    return coursesIndex.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.eco.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [coursesIndex, searchQuery]);

  const whiteCourses = useMemo(
    () => filteredCourses.filter((c) => c.side === 'w' && c.category !== 'gambit'),
    [filteredCourses]
  );

  const blackCourses = useMemo(
    () => filteredCourses.filter((c) => c.side === 'b' && c.category !== 'gambit'),
    [filteredCourses]
  );

  const gambitCourses = useMemo(
    () => filteredCourses.filter((c) => c.category === 'gambit'),
    [filteredCourses]
  );

  const totalDue = useMemo(
    () => getTotalDueCount(coursesIndex),
    [coursesIndex, getTotalDueCount]
  );

  const exitTrainer = useCallback(() => {
    if (routeCourseId === 'review') {
      onOpeningsRouteChange?.(null);
    } else if (routeCourseId) {
      onOpeningsRouteChange?.(routeCourseId, null);
    }
  }, [onOpeningsRouteChange, routeCourseId]);

  const guideModal = (
    <Modal
      open={isGuideOpen}
      onClose={() => setIsGuideOpen(false)}
      label={t('Off-book survival guide')}
      variant="wide"
    >
      <div className="lm-dialog-header">
        <h2 className="lm-dialog-title">{t('What if your opponent leaves theory?')}</h2>
        <button
          type="button"
          onClick={() => setIsGuideOpen(false)}
          className="lm-icon-btn"
          aria-label={t('Close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="lm-dialog-body lm-openings-principles-list">
        {OFF_BOOK_PRINCIPLES.map((item) => (
          <div key={item.id} className="lm-openings-principle-item">
            <div className="lm-openings-principle-title">{t(item.title)}</div>
            <div className="lm-openings-principle-desc">{t(item.description)}</div>
          </div>
        ))}
      </div>

      <div className="lm-dialog-footer">
        <button
          type="button"
          onClick={() => setIsGuideOpen(false)}
          className="lm-btn lm-btn-primary"
        >
          {t('Got it')}
        </button>
      </div>
    </Modal>
  );

  if (trainerSession !== null) {
    if (trainerSession.kind === 'tree') {
      return (
        <OpeningTreeTrainer
          course={trainerSession.course}
          lines={trainerSession.lines}
          sessionTitle={trainerSession.title}
          settings={settings}
          engine={engine}
          isEngineReady={isEngineReady}
          onExit={exitTrainer}
          onPlayVsBot={onPlayVsBot}
        />
      );
    }

    if (trainerSession.kind === 'offbook') {
      return (
        <OpeningOffBookTrainer
          course={trainerSession.course}
          settings={settings}
          engine={engine}
          isEngineReady={isEngineReady}
          onExit={exitTrainer}
          onPlayVsBot={onPlayVsBot}
        />
      );
    }

    return (
      <OpeningTrainer
        items={trainerSession.items}
        sessionTitle={trainerSession.title}
        courseIntro={trainerSession.courseIntro}
        knownCourseFens={trainerSession.knownCourseFens}
        sessionScope={trainerSession.scope}
        courseLinesTotal={trainerSession.courseLinesTotal}
        settings={settings}
        engine={engine}
        isEngineReady={isEngineReady}
        onRecordReview={recordLineReview}
        onIntroCompleted={markIntroCompleted}
        onExit={exitTrainer}
        onPlayVsBot={onPlayVsBot}
      />
    );
  }

  if (routeCourseId) {
    if (isLoadingCourse || !activeCourse) {
      return (
        <div className="lm-learn">
          <section className="lm-panel">
            <div className="lm-empty">
              {isLoadingCourse ? t('Loading opening course…') : t('Opening not found.')}
            </div>
          </section>
        </div>
      );
    }

    const allCourseLines = activeCourse.sections.flatMap((s) => s.lines);
    const stats = getCourseStats(
      activeCourse.id,
      activeCourse.linesCount,
      Date.now(),
      allCourseLines
    );
    const progressPct =
      activeCourse.linesCount > 0
        ? Math.round((stats.completedCount / activeCourse.linesCount) * 100)
        : 0;
    const isFlipped = activeCourse.side === 'b';
    let previewBoard: ReturnType<typeof Chess.prototype.board> = [];
    try {
      previewBoard = new Chess(activeCourse.previewFen).board();
    } catch {
      previewBoard = new Chess().board();
    }
    const lastMoveColor = boardTheme.lastMove ?? 'rgba(155, 199, 0, 0.45)';

    const essentialLines = getEssentialLines(activeCourse);
    const essentialIds = new Set(essentialLines.map((l) => l.id));
    const unlearnedEssentialCount = essentialLines.filter(
      (l) => !getLineProgress(activeCourse.id, l.id)
    ).length;
    const essentialsComplete =
      essentialLines.length > 0 && unlearnedEssentialCount === 0;

    const newLines: string[] = [];
    const dueLines: string[] = [];
    const mistakeLines: string[] = [];
    let learnedLinesCount = 0;
    const now = Date.now();

    for (const line of allCourseLines) {
      const prog = getLineProgress(activeCourse.id, line.id);
      if (!prog) {
        newLines.push(line.id);
      } else {
        learnedLinesCount += 1;
        if (prog.nextReviewAt <= now) {
          dueLines.push(line.id);
        } else if (prog.mistakesCount > 0) {
          mistakeLines.push(line.id);
        }
      }
    }

    const isIdeasExpanded = ideasOpenCourseId === activeCourse.id;
    const hasQuickStart = unlearnedEssentialCount > 0;
    const hasLearnAll =
      newLines.length > 0 &&
      (newLines.length > unlearnedEssentialCount || unlearnedEssentialCount === 0);
    const hasBothLearn = hasQuickStart && hasLearnAll;
    const hasIdeas = Boolean(activeCourse.ideas && activeCourse.ideas.length > 0);
    const secondaryActions: Array<{
      id: string;
      label: string;
      icon: LucideIcon;
      primary?: boolean;
      onClick: () => void;
    }> = [];

    if (dueLines.length > 0) {
      secondaryActions.push({
        id: 'due',
        label: t('Review due ({count})', { count: dueLines.length }),
        icon: RotateCcw,
        primary: newLines.length === 0,
        onClick: () => startCourseTraining('due'),
      });
    }
    if (mistakeLines.length > 0) {
      secondaryActions.push({
        id: 'mistakes',
        label: t('Mistakes ({count})', { count: mistakeLines.length }),
        icon: AlertCircle,
        onClick: () => startCourseTraining('mistakes'),
      });
    }
    if (learnedLinesCount >= 2) {
      secondaryActions.push({
        id: 'tree',
        label: t('Spar learned ({count})', { count: learnedLinesCount }),
        icon: GitBranch,
        primary:
          newLines.length === 0 && dueLines.length === 0 && mistakeLines.length === 0,
        onClick: () => startCourseTraining('tree'),
      });
    }
    secondaryActions.push(
      {
        id: 'tree-all',
        label: t('Spar full tree'),
        icon: GitBranch,
        onClick: () => startCourseTraining('tree-all'),
      },
      {
        id: 'intro',
        label: t('Overview'),
        icon: BookOpen,
        onClick: () => startCourseTraining('intro'),
      },
      {
        id: 'offbook',
        label: t('Off-book sparring'),
        icon: ShieldAlert,
        onClick: () => startCourseTraining('offbook'),
      },
      {
        id: 'guide',
        label: t('Off-book guide'),
        icon: Compass,
        onClick: () => setIsGuideOpen(true),
      }
    );

    const renderDetailBoard = (modifier: string) => (
      <div className={`lm-opening-detail-board ${modifier}`} aria-hidden="true">
        {Array.from({ length: 64 }, (_, idx) => {
          const viewRow = Math.floor(idx / 8);
          const viewCol = idx % 8;
          const r = isFlipped ? 7 - viewRow : viewRow;
          const c = isFlipped ? 7 - viewCol : viewCol;
          const isLight = (r + c) % 2 === 0;
          const sqName = `${FILES[c]}${8 - r}`;
          const isHighlighted =
            activeCourse.previewLastMove?.from === sqName ||
            activeCourse.previewLastMove?.to === sqName;
          const piece = previewBoard[r][c];
          const pieceCode = piece ? `${piece.color}${piece.type.toUpperCase()}` : null;
          const rankLabel = viewCol === 0 ? String(8 - r) : null;
          const fileLabel = viewRow === 7 ? FILES[c] : null;
          const coordColor = isLight ? boardTheme.dark : boardTheme.light;

          return (
            <div
              key={sqName}
              className="lm-opening-mini-sq"
              style={{ backgroundColor: isLight ? boardTheme.light : boardTheme.dark }}
            >
              {isHighlighted && (
                <span
                  className="lm-opening-mini-hl"
                  style={{ backgroundColor: lastMoveColor }}
                />
              )}
              {rankLabel && (
                <span
                  className="lm-opening-mini-coord lm-opening-mini-coord--rank"
                  style={{ color: coordColor }}
                >
                  {rankLabel}
                </span>
              )}
              {fileLabel && (
                <span
                  className="lm-opening-mini-coord lm-opening-mini-coord--file"
                  style={{ color: coordColor }}
                >
                  {fileLabel}
                </span>
              )}
              {pieceCode && (
                <img
                  src={`/pieces/${settings.pieceSetId}/${pieceCode}.svg`}
                  alt=""
                  draggable={false}
                />
              )}
            </div>
          );
        })}
      </div>
    );

    return (
      <>
      <div className="lm-learn lm-tab-enter">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <button
              type="button"
              onClick={() =>
                onGoBack ? onGoBack('openings') : onOpeningsRouteChange?.(null)
              }
              className="lm-btn lm-btn-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('All openings')}</span>
            </button>
            <div className="lm-panel-header-actions">
              <span className="lm-rating">{activeCourse.eco}</span>
              <div className="lm-opening-header-prog">
                <span className="lm-rating normal-case tracking-normal">
                  {t('{done} / {total} lines', {
                    done: stats.completedCount,
                    total: activeCourse.linesCount,
                  })}
                </span>
                <div className="lm-progress lm-opening-header-bar" aria-hidden="true">
                  <div className="lm-progress-bar" style={{ width: `${progressPct}%` }} />
                </div>
              </div>
            </div>
          </div>

          <div className="lm-opening-detail-hero">
            {renderDetailBoard('lm-opening-detail-board--desktop')}

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="lm-lobby-title">{t(activeCourse.title)}</h1>
                <span className="lm-learn-focus-pill">
                  {activeCourse.side === 'w' ? t('White') : t('Black')}
                </span>
                {essentialsComplete && (
                  <span className="lm-learn-done-pill">{t('Essentials ready')}</span>
                )}
              </div>
              {renderDetailBoard('lm-opening-detail-board--mobile')}
              <div className={`lm-opening-desc-card ${isIdeasExpanded ? 'is-open' : ''}`}>
                {hasIdeas ? (
                  <button
                    type="button"
                    onClick={() =>
                      setIdeasOpenCourseId(isIdeasExpanded ? null : activeCourse.id)
                    }
                    className="lm-opening-desc-trigger"
                    aria-expanded={isIdeasExpanded}
                  >
                    <span className="lm-opening-desc-icon" aria-hidden="true">
                      <Lightbulb className="h-4 w-4" />
                    </span>
                    <span className="lm-opening-desc-text">
                      {t(activeCourse.description)}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--text-muted)] lm-opening-ideas-chevron lm-opening-desc-chevron ${
                        isIdeasExpanded ? 'is-open' : ''
                      }`}
                    />
                  </button>
                ) : (
                  <div className="lm-opening-desc-trigger lm-opening-desc-trigger--static">
                    <span className="lm-opening-desc-icon" aria-hidden="true">
                      <Lightbulb className="h-4 w-4" />
                    </span>
                    <span className="lm-opening-desc-text">
                      {t(activeCourse.description)}
                    </span>
                  </div>
                )}

                {hasIdeas && (
                  <ul
                    className={`lm-opening-ideas ${
                      isIdeasExpanded ? 'is-open' : ''
                    } lm-opening-desc-list`}
                  >
                    {activeCourse.ideas!.map((idea) => (
                      <li key={idea}>{t(idea)}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="lm-learn-summary-bar">
                <div className="lm-progress">
                  <div className="lm-progress-bar" style={{ width: `${progressPct}%` }} />
                </div>
              </div>

              <div
                className={`lm-opening-actions ${
                  hasBothLearn ? 'lm-opening-actions--split' : ''
                }`}
              >
                {hasQuickStart && (
                  <button
                    type="button"
                    onClick={() => startCourseTraining('essentials')}
                    className="lm-btn lm-btn-primary lm-btn-sm lm-opening-primary-btn lm-opening-cta-hero"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>
                      {t('Quick Start: Essentials ({count})', {
                        count: unlearnedEssentialCount,
                      })}
                    </span>
                  </button>
                )}

                {hasLearnAll && (
                  <button
                    type="button"
                    onClick={() => startCourseTraining('learn')}
                    className={`lm-btn lm-btn-sm lm-opening-primary-btn ${
                      unlearnedEssentialCount === 0
                        ? 'lm-btn-primary lm-opening-cta-hero'
                        : 'lm-opening-cta-sub'
                    }`}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>
                      {unlearnedEssentialCount === 0
                        ? t('Learn remaining ({count})', { count: newLines.length })
                        : t('Learn all ({count})', { count: newLines.length })}
                    </span>
                  </button>
                )}

                {secondaryActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={action.onClick}
                      className={`lm-btn lm-btn-sm lm-opening-secondary-actions ${
                        action.primary ? 'lm-btn-primary' : ''
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{action.label}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setIsCourseMenuOpen(true)}
                  className={`lm-btn lm-btn-sm lm-opening-more-btn ${
                    !hasBothLearn ? 'lm-opening-more-btn--wide' : ''
                  }`}
                  aria-label={t('More actions')}
                  title={t('More actions')}
                >
                  <Ellipsis className="h-4 w-4" />
                  {!hasBothLearn && <span>{t('More actions')}</span>}
                </button>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={skipRepeatedMoves}
                onClick={() => setSkipRepeatedMoves((prev) => !prev)}
                className="lm-opening-mode-toggle"
              >
                <span className="lm-opening-mode-copy">
                  <span className="lm-opening-mode-title">
                    {t('Skip repeated opening moves')}
                  </span>
                  <span className="lm-opening-mode-sub">
                    {skipRepeatedMoves
                      ? t('Jump straight to the new branch move')
                      : t('Play every line from move 1')}
                  </span>
                </span>
                <span
                  className={`lm-switch ${skipRepeatedMoves ? 'is-on' : ''}`}
                  aria-hidden="true"
                >
                  <span className="lm-switch-thumb" />
                </span>
              </button>
            </div>
          </div>
        </section>

        {activeCourse.sections.map((section) => (
          <section key={section.id} className="lm-panel">
            <div className="lm-panel-header">
              <span>{t(section.title)}</span>
              <div className="flex items-center gap-2">
                <span className="lm-muted normal-case tracking-normal">
                  {t('{count} lines', { count: section.lines.length })}
                </span>
                <button
                  type="button"
                  onClick={() => startCourseTraining(`section:${section.id}`)}
                  className="lm-btn lm-btn-sm lm-btn-primary"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{t('Train section')}</span>
                </button>
              </div>
            </div>

            <ul className="lm-bot-list">
              {section.lines.map((line, idx) => {
                const prog = getLineProgress(activeCourse.id, line.id);
                const isDue = prog ? prog.nextReviewAt <= Date.now() : false;
                const isCore = essentialIds.has(line.id);
                const playerMovesCount = line.steps.filter((s) => s.actor === 'player').length;

                return (
                  <li key={line.id}>
                    <button
                      type="button"
                      onClick={() => startCourseTraining(`line:${line.id}`)}
                      className="lm-bot-row lm-learn-cat-row"
                    >
                      <div
                        className={`lm-learn-icon ${
                          prog?.status === 'mastered' ? 'lm-learn-icon--done' : ''
                        }`}
                      >
                        {prog?.status === 'mastered' ? (
                          <Check className="h-5 w-5" />
                        ) : isDue ? (
                          <RotateCcw className="h-4 w-4" />
                        ) : (
                          <span className="lm-learn-level-num">{idx + 1}</span>
                        )}
                      </div>

                      <div className="lm-bot-info flex-1 min-w-0">
                        <div className="lm-bot-name">
                          <span>{t(line.title)}</span>
                          {isCore && (
                            <span className="lm-learn-focus-pill lm-learn-focus-pill--theory">
                              {t('Core')}
                            </span>
                          )}
                          {line.frequencyPct !== undefined && (
                            <span className="lm-rating">{t('{pct}% games', { pct: line.frequencyPct })}</span>
                          )}
                          {prog?.status === 'mastered' && (
                            <span className="lm-learn-done-pill">{t('Mastered')}</span>
                          )}
                          {isDue && prog?.status !== 'mastered' && (
                            <span className="lm-learn-focus-pill">{t('Due')}</span>
                          )}
                        </div>
                        <div className="lm-bot-desc">
                          {t('{count} player moves', { count: playerMovesCount })} ·{' '}
                          {line.steps.map((s) => s.san).join(' ')}
                        </div>
                      </div>

                      <div className="lm-bot-meta flex items-center gap-2">
                        <span className="lm-bot-style">
                          {prog ? t(prog.status) : t('New')}
                        </span>
                        {prog && (
                          <span className="lm-opening-card-prog">
                            {formatNextReview(prog.nextReviewAt)}
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <Modal
        open={isCourseMenuOpen}
        onClose={() => setIsCourseMenuOpen(false)}
        label={t('More actions')}
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{t('More actions')}</h2>
          <button
            type="button"
            onClick={() => setIsCourseMenuOpen(false)}
            className="lm-icon-btn"
            aria-label={t('Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body lm-opening-menu-list">
          {secondaryActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  setIsCourseMenuOpen(false);
                  action.onClick();
                }}
                className="lm-opening-menu-item"
              >
                <Icon className="h-4 w-4" />
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      </Modal>

      {guideModal}
      </>
    );
  }

  const renderSection = (
    title: string,
    side: 'w' | 'b' | 'gambit',
    items: OpeningCourseMeta[]
  ) => {
    const isGrid = expandedSide === side;

    return (
      <section className="lm-openings-section">
        <div className="lm-openings-section-head">
          <h2 className="lm-openings-section-title">{title}</h2>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setExpandedSide(isGrid ? null : side)}
              className="lm-link-btn"
            >
              {isGrid ? t('Show carousel') : t('All ({count})', { count: items.length })}
            </button>
          )}
        </div>

        {isLoadingIndex ? (
          <div className="lm-panel lm-empty">{t('Loading openings…')}</div>
        ) : items.length === 0 ? (
          <div className="lm-panel lm-empty">{t('No openings match your search.')}</div>
        ) : (
          <div className={isGrid ? 'lm-openings-grid' : 'lm-openings-rail'}>
            {items.map((course) => {
              const stats = getCourseStats(course.id, course.linesCount);
              return (
                <OpeningPreviewCard
                  key={course.id}
                  course={course}
                  boardTheme={boardTheme}
                  pieceSetId={settings.pieceSetId}
                  completedCount={stats.completedCount}
                  dueCount={stats.dueCount}
                  showSideBadge={side === 'gambit'}
                  onClick={() => onOpeningsRouteChange?.(course.id)}
                />
              );
            })}
          </div>
        )}
      </section>
    );
  };

  return (
    <>
      <div className="lm-learn lm-openings">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Openings')}</span>
            <div className="lm-panel-header-actions">
              <span className="lm-rating normal-case tracking-normal">
                {t('{count} courses', { count: coursesIndex.length })}
              </span>
              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="lm-btn lm-btn-sm"
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{t('Principles')}</span>
              </button>
            </div>
          </div>

        <div className="lm-lobby-top">
          <div className="min-w-0 flex-1">
            <h1 className="lm-lobby-title">{t('Opening Repertoire')}</h1>
            <p className="lm-lobby-sub">
              {t('Start with Essentials to learn the core 4–5 lines, then drill the full tree from memory until they stick.')}
            </p>
          </div>

          <div className="lm-studio-search-wrap lm-openings-search">
            <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('Search opening or ECO…')}
              className="lm-studio-search-input"
              aria-label={t('Search openings')}
            />
          </div>
        </div>

        {totalDue > 0 && (
          <div className="border-t border-[var(--border)] px-4 py-3">
            <button
              type="button"
              onClick={() => void startDailyReview()}
              className="lm-btn lm-btn-primary lm-btn-sm w-full"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              <span>{t('Review now ({count})', { count: totalDue })}</span>
            </button>
          </div>
        )}
      </section>

      {renderSection(t('Openings for White'), 'w', whiteCourses)}
      {renderSection(t('Openings for Black'), 'b', blackCourses)}
      {gambitCourses.length > 0 &&
        renderSection(t('Defense vs Gambits'), 'gambit', gambitCourses)}
    </div>

    {guideModal}
  </>
);
}

interface OpeningsWorkspaceProps {
  settings: GameSettings;
  engine: ReturnType<typeof useStockfish>;
  isEngineReady: boolean;
  routeCourseId?: string | null;
  routeTarget?: string | null;
  onOpeningsRouteChange?: (courseId: string | null, target?: string | null) => void;
  onGoBack?: (fallbackPath: string) => void;
  onTrainerActiveChange?: (active: boolean) => void;
  onPlayVsBot?: (
    moves: Array<{ from: string; to: string; promotion?: string }>,
    side: 'w' | 'b',
    startFen?: string
  ) => void;
}