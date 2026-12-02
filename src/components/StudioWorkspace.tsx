import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  ExternalLink,
  Eye,
  GraduationCap,
  Layers,
  Lightbulb,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  Undo2,
  User,
  X,
} from 'lucide-react';
import type { GameSettings } from '../hooks/useGameSettings';
import { useStudioProgress } from '../hooks/useStudioProgress';
import type { useStockfish } from '../hooks/useStockfish';
import { CURATED_STUDIES, STUDIO_CATEGORIES } from '../studio/catalog';
import {
  BOARD_THEMES,
  type EvalInfo,
  type HintState,
  type MoveClassification,
} from '../types/chess';
import type {
  CuratedStudyMeta,
  ParsedStudio,
  StudioCategoryId,
  StudioChapter,
  StudioDefaultMode,
  StudyNode,
} from '../types/studio';
import {
  fetchLichessStudiesByUser,
  fetchLichessStudyPgn,
  getLichessStudyUrl,
  parseLichessStudyInput,
  type LichessStudySummary,
} from '../utils/lichessApi';
import { getCachedStudyPgn, saveCachedStudyPgn } from '../utils/studioCache';
import { isMistakeNag, parseStudyPgn } from '../utils/studioPgn';
import { playChessMoveSound, playSound } from '../utils/sound';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { MarkdownComment } from './MarkdownComment';
import { Modal } from './Modal';
import { StudyMoveTree } from './StudyMoveTree';

type Engine = ReturnType<typeof useStockfish>;

interface StudioWorkspaceProps {
  settings: GameSettings;
  engine: Engine;
  isEngineReady: boolean;
  onStudioActiveChange?: (active: boolean) => void;
}

interface AdhocSnap {
  fen: string;
  san: string;
  from: string;
  to: string;
}

interface InteractiveAltBranch {
  node: StudyNode;
  isMistake: boolean;
}

function getParentNodeId(nodeId: string): string | null {
  const lastDot = nodeId.lastIndexOf('.');
  if (lastDot < 0) return null;
  return nodeId.slice(0, lastDot);
}

function getTargetBranchPath(chapter: StudioChapter, targetNodeId: string): StudyNode[] {
  const path: StudyNode[] = [];
  let cursorId: string | null = targetNodeId;
  while (cursorId) {
    const node = chapter.nodeMap[cursorId];
    if (!node) break;
    if (node.ply > 0) path.push(node);
    cursorId = getParentNodeId(cursorId);
  }
  return path.reverse();
}

export function StudioWorkspace({
  settings,
  engine,
  isEngineReady,
  onStudioActiveChange,
}: StudioWorkspaceProps) {
  const { evalInfo, evaluatePosition } = engine;
  const { isChapterCompleted, markChapterCompleted, recordRecentStudy, recentStudies } =
    useStudioProgress();

  // lobby state
  const [categoryFilter, setCategoryFilter] = useState<StudioCategoryId | 'all'>('all');
  const [urlInput, setUrlInput] = useState('');
  const [userInput, setUserInput] = useState('');
  const [userStudies, setUserStudies] = useState<LichessStudySummary[]>([]);
  const [userSearchLabel, setUserSearchLabel] = useState<string | null>(null);
  const [isSearchingUser, setIsSearchingUser] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  // loaded studio state
  const [studio, setStudio] = useState<ParsedStudio | null>(null);
  const [loadingStudyId, setLoadingStudyId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [activeNodeId, setActiveNodeId] = useState('0');
  const [mode, setMode] = useState<StudioDefaultMode>('study');
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [showEval, setShowEval] = useState(false);
  const [isChaptersModalOpen, setIsChaptersModalOpen] = useState(false);
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);

  // study mode adhoc off book exploration
  const [adhocBaseId, setAdhocBaseId] = useState<string | null>(null);
  const [adhocSnaps, setAdhocSnaps] = useState<AdhocSnap[]>([]);
  const [adhocIndex, setAdhocIndex] = useState(-1);

  // interactive mode state
  const [interactiveColor, setInteractiveColor] = useState<'w' | 'b'>('w');
  const [interactiveCompleted, setInteractiveCompleted] = useState(false);
  const [interactiveFeedback, setInteractiveFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [wrongPreviewSnap, setWrongPreviewSnap] = useState<AdhocSnap | null>(null);
  const [altBranchPrompt, setAltBranchPrompt] = useState<InteractiveAltBranch | null>(null);
  const [hintState, setHintState] = useState<HintState | null>(null);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set(['0']));
  const [isAutoReplying, setIsAutoReplying] = useState(false);

  const sessionRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    onStudioActiveChange?.(studio !== null);
    return () => onStudioActiveChange?.(false);
  }, [onStudioActiveChange, studio]);

  const currentChapter: StudioChapter | null = studio?.chapters[chapterIndex] ?? null;

  const activeNode: StudyNode | null = useMemo(() => {
    if (!currentChapter) return null;
    return currentChapter.nodeMap[activeNodeId] ?? currentChapter.root;
  }, [activeNodeId, currentChapter]);

  const resetChapterState = useCallback(
    (
      chapter: StudioChapter,
      targetMode: StudioDefaultMode,
      nextStudio?: ParsedStudio
    ) => {
      clearTimers();
      sessionRef.current += 1;
      const sessionId = sessionRef.current;

      const resolvedMode: StudioDefaultMode = chapter.isTextOnly ? 'study' : targetMode;
      const playerSide: 'w' | 'b' = chapter.orientation === 'black' ? 'b' : 'w';

      setMode(resolvedMode);
      setActiveNodeId('0');
      setBoardOrientation(chapter.orientation);
      setAdhocBaseId(null);
      setAdhocSnaps([]);
      setAdhocIndex(-1);

      setInteractiveColor(playerSide);
      setInteractiveCompleted(false);
      setInteractiveFeedback('none');
      setWrongPreviewSnap(null);
      setAltBranchPrompt(null);
      setHintState(null);
      setRevealedIds(new Set(['0']));
      setIsAutoReplying(false);

      if (resolvedMode === 'interactive' && !chapter.isTextOnly) {
        try {
          const startChess = new Chess(chapter.startFen);
          const firstChild = chapter.root.children[0];
          if (startChess.turn() !== playerSide && firstChild) {
            setIsAutoReplying(true);
            scheduleTimer(() => {
              if (sessionRef.current !== sessionId) return;
              setActiveNodeId(firstChild.id);
              setRevealedIds(new Set(['0', firstChild.id]));
              setIsAutoReplying(false);
              playSound('move', settings.soundEnabled);
            }, 340);
          }
        } catch {
          // ignore malformed fen
        }
      }

      if (nextStudio && chapter.isTextOnly) {
        markChapterCompleted(nextStudio.id, chapter.id);
      }
    },
    [clearTimers, markChapterCompleted, scheduleTimer, settings.soundEnabled]
  );

  const openStudyById = useCallback(
    async (
      studyId: string,
      options?: {
        targetChapterId?: string;
        defaultMode?: StudioDefaultMode;
        forceRefresh?: boolean;
        meta?: CuratedStudyMeta;
      }
    ) => {
      const sessionId = ++sessionRef.current;
      clearTimers();
      setLobbyError(null);
      if (options?.forceRefresh) {
        setIsRefreshing(true);
      } else {
        setLoadingStudyId(studyId);
      }

      try {
        let rawPgn: string | null = null;
        let fetchedAt = Date.now();

        if (!options?.forceRefresh) {
          const cached = getCachedStudyPgn(studyId);
          if (cached) {
            rawPgn = cached.rawPgn;
            fetchedAt = cached.fetchedAt;
          }
        }

        if (!rawPgn) {
          try {
            rawPgn = await fetchLichessStudyPgn(studyId);
            fetchedAt = Date.now();
            saveCachedStudyPgn(studyId, rawPgn, fetchedAt);
          } catch (err) {
            const stale = getCachedStudyPgn(studyId, true);
            if (stale) {
              rawPgn = stale.rawPgn;
              fetchedAt = stale.fetchedAt;
            } else {
              throw err;
            }
          }
        }

        if (sessionRef.current !== sessionId) return;

        const parsed = parseStudyPgn(studyId, rawPgn, fetchedAt);
        if (parsed.chapters.length === 0) {
          throw new Error('This study has no readable chapters.');
        }

        if (options?.meta && parsed.title.startsWith('Lichess Study ')) {
          parsed.title = options.meta.title;
        }

        let startChapterIdx = 0;
        if (options?.targetChapterId) {
          const foundIdx = parsed.chapters.findIndex((c) => c.id === options.targetChapterId);
          if (foundIdx >= 0) startChapterIdx = foundIdx;
        }

        const initialChapter = parsed.chapters[startChapterIdx];
        const initialMode =
          options?.defaultMode ?? options?.meta?.defaultMode ?? 'study';

        setStudio(parsed);
        setChapterIndex(startChapterIdx);
        recordRecentStudy({
          id: parsed.id,
          title: parsed.title,
          author: parsed.author,
          chaptersCount: parsed.chapters.length,
        });
        resetChapterState(initialChapter, initialMode, parsed);
      } catch (err) {
        if (sessionRef.current !== sessionId) return;
        const msg = err instanceof Error ? err.message : 'Failed to load study from Lichess.';
        setLobbyError(msg);
      } finally {
        if (sessionRef.current === sessionId) {
          setLoadingStudyId(null);
          setIsRefreshing(false);
        }
      }
    },
    [clearTimers, recordRecentStudy, resetChapterState]
  );

  const handleOpenFromUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLichessStudyInput(urlInput);
    if (!parsed) {
      setLobbyError('Paste a valid Lichess study URL (e.g. https://lichess.org/study/iCORwmvf) or 8-character ID.');
      return;
    }
    void openStudyById(parsed.studyId, { targetChapterId: parsed.chapterId });
  };

  const handleSearchUserStudies = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = userInput.trim().replace(/^@/, '');
    if (!clean) return;
    setLobbyError(null);
    setIsSearchingUser(true);
    try {
      const list = await fetchLichessStudiesByUser(clean);
      setUserStudies(list);
      setUserSearchLabel(clean);
      if (list.length === 0) {
        setLobbyError(`User "@${clean}" has no public studies.`);
      }
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Failed to search user studies.');
      setUserStudies([]);
      setUserSearchLabel(null);
    } finally {
      setIsSearchingUser(false);
    }
  };

  const selectChapter = useCallback(
    (idx: number) => {
      if (!studio || idx < 0 || idx >= studio.chapters.length) return;
      const nextChapter = studio.chapters[idx];
      setChapterIndex(idx);
      setIsChaptersModalOpen(false);
      resetChapterState(nextChapter, mode, studio);
    },
    [mode, resetChapterState, studio]
  );

  const switchMode = useCallback(
    (nextMode: StudioDefaultMode) => {
      if (!currentChapter || !studio) return;
      if (nextMode === 'interactive' && currentChapter.isTextOnly) return;
      resetChapterState(currentChapter, nextMode, studio);
    },
    [currentChapter, resetChapterState, studio]
  );

  const selectNode = useCallback((nodeId: string) => {
    setAdhocBaseId(null);
    setAdhocSnaps([]);
    setAdhocIndex(-1);
    setHintState(null);
    setAltBranchPrompt(null);
    setWrongPreviewSnap(null);
    setInteractiveFeedback('none');
    setActiveNodeId(nodeId);
  }, []);

  const stepBackward = useCallback(() => {
    if (!currentChapter || !activeNode) return;
    if (adhocIndex > 0) {
      setAdhocIndex(adhocIndex - 1);
      return;
    }
    if (adhocIndex === 0) {
      setAdhocBaseId(null);
      setAdhocSnaps([]);
      setAdhocIndex(-1);
      return;
    }

    const parentId = getParentNodeId(activeNode.id);
    if (parentId) {
      setHintState(null);
      setAltBranchPrompt(null);
      setInteractiveFeedback('none');
      setActiveNodeId(parentId);
    }
  }, [activeNode, adhocIndex, currentChapter]);

  const stepForward = useCallback(() => {
    if (!currentChapter || !activeNode) return;
    if (adhocBaseId !== null && adhocIndex < adhocSnaps.length - 1) {
      setAdhocIndex(adhocIndex + 1);
      return;
    }
    if (adhocBaseId !== null) return;

    const next = activeNode.children[0];
    if (!next) return;
    if (mode === 'interactive' && !revealedIds.has(next.id)) return;

    setHintState(null);
    setActiveNodeId(next.id);
  }, [activeNode, adhocBaseId, adhocIndex, adhocSnaps.length, currentChapter, mode, revealedIds]);

  useEffect(() => {
    if (!studio || isChaptersModalOpen || isNoteModalOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || key === 'a' || e.code === 'KeyA') {
        e.preventDefault();
        stepBackward();
      } else if (e.key === 'ArrowRight' || key === 'd' || e.code === 'KeyD') {
        e.preventDefault();
        stepForward();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isChaptersModalOpen, isNoteModalOpen, stepBackward, stepForward, studio]);

  const displayedFen = useMemo(() => {
    if (wrongPreviewSnap) return wrongPreviewSnap.fen;
    if (altBranchPrompt) return altBranchPrompt.node.fen;
    if (adhocBaseId !== null && adhocIndex >= 0 && adhocSnaps[adhocIndex]) {
      return adhocSnaps[adhocIndex].fen;
    }
    return activeNode?.fen ?? new Chess().fen();
  }, [activeNode?.fen, adhocBaseId, adhocIndex, adhocSnaps, altBranchPrompt, wrongPreviewSnap]);

  const displayedChess = useMemo(() => {
    try {
      return new Chess(displayedFen);
    } catch {
      return new Chess();
    }
  }, [displayedFen]);

  useEffect(() => {
    if (studio && showEval && isEngineReady) {
      evaluatePosition(displayedFen, true);
    }
  }, [displayedFen, evaluatePosition, isEngineReady, showEval, studio]);

  const effectiveEvalInfo = useMemo<EvalInfo | null>(() => {
    if (!showEval) return null;
    if (displayedChess.isCheckmate()) {
      return { type: 'mate', value: displayedChess.turn() === 'w' ? -1 : 1 };
    }
    if (displayedChess.isStalemate() || displayedChess.isDraw()) {
      return { type: 'cp', value: 0 };
    }
    if (adhocBaseId === null && !wrongPreviewSnap && !altBranchPrompt && activeNode?.evalInfo) {
      return activeNode.evalInfo;
    }
    return evalInfo;
  }, [
    activeNode?.evalInfo,
    adhocBaseId,
    altBranchPrompt,
    displayedChess,
    evalInfo,
    showEval,
    wrongPreviewSnap,
  ]);

  const handleStudyBoardMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!currentChapter || !activeNode) return false;

      const baseFen =
        adhocBaseId !== null && adhocIndex >= 0 && adhocSnaps[adhocIndex]
          ? adhocSnaps[adhocIndex].fen
          : activeNode.fen;

      const chess = new Chess(baseFen);
      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const nextFen = chess.fen();
      playChessMoveSound(chess, mv, settings.soundEnabled);

      if (adhocBaseId === null) {
        const matched = activeNode.children.find((c) => c.uci === playedUci);
        if (matched) {
          setActiveNodeId(matched.id);
          return true;
        }
        setAdhocBaseId(activeNode.id);
        setAdhocSnaps([{ fen: nextFen, san: mv.san, from: mv.from, to: mv.to }]);
        setAdhocIndex(0);
        return true;
      }

      const existingNext = adhocSnaps[adhocIndex + 1];
      if (existingNext && existingNext.fen === nextFen) {
        setAdhocIndex(adhocIndex + 1);
        return true;
      }

      const kept = adhocSnaps.slice(0, adhocIndex + 1);
      const updated = [...kept, { fen: nextFen, san: mv.san, from: mv.from, to: mv.to }];
      setAdhocSnaps(updated);
      setAdhocIndex(updated.length - 1);
      return true;
    },
    [activeNode, adhocBaseId, adhocIndex, adhocSnaps, currentChapter, settings.soundEnabled]
  );

  const handleInteractiveBoardMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q'): boolean => {
      if (!studio || !currentChapter || !activeNode) return false;
      if (isAutoReplying || interactiveCompleted || wrongPreviewSnap || altBranchPrompt) {
        return false;
      }
      if (activeNode.children.length === 0) return false;

      const chess = new Chess(activeNode.fen);
      if (chess.turn() !== interactiveColor) return false;

      let mv: Move;
      try {
        mv = chess.move({ from, to, promotion });
      } catch {
        return false;
      }

      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const nextFen = chess.fen();
      const sessionId = sessionRef.current;

      const mainChild = activeNode.children[0];
      if (mainChild && mainChild.uci === playedUci) {
        setHintState(null);
        setInteractiveFeedback('correct');
        setActiveNodeId(mainChild.id);
        setRevealedIds((prev) => new Set(prev).add(mainChild.id));
        playChessMoveSound(chess, mv, settings.soundEnabled);

        if (mainChild.children.length === 0) {
          setInteractiveCompleted(true);
          markChapterCompleted(studio.id, currentChapter.id);
          scheduleTimer(() => {
            if (sessionRef.current === sessionId) {
              playSound('solved', settings.soundEnabled);
            }
          }, 180);
          return true;
        }

        const oppReply = mainChild.children[0];
        setIsAutoReplying(true);
        scheduleTimer(() => {
          if (sessionRef.current !== sessionId) return;
          setActiveNodeId(oppReply.id);
          setRevealedIds((prev) => new Set(prev).add(oppReply.id));
          setIsAutoReplying(false);
          setInteractiveFeedback('none');
          try {
            const replyChess = new Chess(mainChild.fen);
            const replyMv = replyChess.move({
              from: oppReply.from!,
              to: oppReply.to!,
              promotion: oppReply.uci && oppReply.uci.length > 4
                ? (oppReply.uci[4] as 'q' | 'r' | 'b' | 'n')
                : undefined,
            });
            playChessMoveSound(replyChess, replyMv, settings.soundEnabled);
          } catch {
            playSound('move', settings.soundEnabled);
          }

          if (oppReply.children.length === 0) {
            setInteractiveCompleted(true);
            markChapterCompleted(studio.id, currentChapter.id);
            scheduleTimer(() => {
              if (sessionRef.current === sessionId) {
                playSound('solved', settings.soundEnabled);
              }
            }, 220);
          }
        }, 420);

        return true;
      }

      const altMatch = activeNode.children.slice(1).find((c) => c.uci === playedUci);
      if (altMatch) {
        const mistake = isMistakeNag(altMatch.nags);
        setHintState(null);
        setRevealedIds((prev) => new Set(prev).add(altMatch.id));
        setAltBranchPrompt({ node: altMatch, isMistake: mistake });
        if (mistake) {
          setInteractiveFeedback('wrong');
          playSound('wrong', settings.soundEnabled);
        } else {
          playChessMoveSound(chess, mv, settings.soundEnabled);
        }
        return true;
      }

      // move is not in pgn at all
      setHintState(null);
      setInteractiveFeedback('wrong');
      setWrongPreviewSnap({ fen: nextFen, san: mv.san, from: mv.from, to: mv.to });
      playSound('wrong', settings.soundEnabled);

      scheduleTimer(() => {
        if (sessionRef.current !== sessionId) return;
        setWrongPreviewSnap(null);
        setInteractiveFeedback('none');
      }, 580);

      return true;
    },
    [
      activeNode,
      altBranchPrompt,
      currentChapter,
      interactiveColor,
      interactiveCompleted,
      isAutoReplying,
      markChapterCompleted,
      scheduleTimer,
      settings.soundEnabled,
      studio,
      wrongPreviewSnap,
    ]
  );

  const handleDismissAltBranch = useCallback(() => {
    setAltBranchPrompt(null);
    setInteractiveFeedback('none');
  }, []);

  const handleFollowAltBranch = useCallback(() => {
    if (!altBranchPrompt || !studio || !currentChapter) return;
    const chosen = altBranchPrompt.node;
    const sessionId = sessionRef.current;

    setAltBranchPrompt(null);
    setInteractiveFeedback('correct');
    setActiveNodeId(chosen.id);

    if (chosen.children.length === 0) {
      setInteractiveCompleted(true);
      markChapterCompleted(studio.id, currentChapter.id);
      playSound('solved', settings.soundEnabled);
      return;
    }

    const oppReply = chosen.children[0];
    setIsAutoReplying(true);
    scheduleTimer(() => {
      if (sessionRef.current !== sessionId) return;
      setActiveNodeId(oppReply.id);
      setRevealedIds((prev) => new Set(prev).add(oppReply.id));
      setIsAutoReplying(false);
      setInteractiveFeedback('none');
      playSound('move', settings.soundEnabled);
      if (oppReply.children.length === 0) {
        setInteractiveCompleted(true);
        markChapterCompleted(studio.id, currentChapter.id);
        playSound('solved', settings.soundEnabled);
      }
    }, 380);
  }, [altBranchPrompt, currentChapter, markChapterCompleted, scheduleTimer, settings.soundEnabled, studio]);

  const handleInteractiveHint = useCallback(() => {
    if (!activeNode || mode !== 'interactive' || interactiveCompleted) return;
    const target = activeNode.children[0];
    if (!target || !target.from || !target.to) return;

    if (hintState && hintState.fen === activeNode.fen) {
      if (hintState.stage === 1) {
        setHintState({ ...hintState, stage: 2 });
      }
      return;
    }

    setHintState({
      fen: activeNode.fen,
      from: target.from,
      to: target.to,
      stage: 1,
    });
  }, [activeNode, hintState, interactiveCompleted, mode]);

  const boardTheme = BOARD_THEMES.find((t) => t.id === settings.boardThemeId) ?? BOARD_THEMES[0];

  if (!studio || !currentChapter || !activeNode) {
    const visibleCurated =
      categoryFilter === 'all'
        ? CURATED_STUDIES
        : CURATED_STUDIES.filter((s) => s.category === categoryFilter);

    return (
      <div className="lm-learn lm-studio-lobby">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>Lichess Studio</span>
            <span className="lm-muted normal-case tracking-normal">
              Browse &amp; practice studies
            </span>
          </div>

          <div className="lm-lobby-top">
            <div className="min-w-0 flex-1">
              <h1 className="lm-lobby-title">Chess Studies</h1>
              <p className="lm-lobby-sub">
                Study annotated games, opening repertoires, and interactive lines from Lichess
                directly in EvalMate with Stockfish 19 analysis.
              </p>
            </div>
          </div>
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>Open from Lichess</span>
            <span className="lm-muted normal-case tracking-normal">URL, Study ID or Username</span>
          </div>

          <div className="lm-panel-body lm-studio-import-grid">
            <form onSubmit={handleOpenFromUrl} className="lm-studio-form">
              <label className="lm-field-label" htmlFor="studio-url-input">
                Study link or ID
              </label>
              <div className="lm-studio-input-row">
                <input
                  id="studio-url-input"
                  type="text"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (lobbyError) setLobbyError(null);
                  }}
                  placeholder="https://lichess.org/study/iCORwmvf"
                  className="lm-input"
                />
                <button
                  type="submit"
                  disabled={!urlInput.trim() || loadingStudyId !== null}
                  className="lm-btn lm-btn-primary"
                >
                  {loadingStudyId ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Link2 className="h-4 w-4" />
                  )}
                  <span>Open</span>
                </button>
              </div>
            </form>

            <form onSubmit={(e) => void handleSearchUserStudies(e)} className="lm-studio-form">
              <label className="lm-field-label" htmlFor="studio-user-input">
                Find by Lichess username
              </label>
              <div className="lm-studio-input-row">
                <input
                  id="studio-user-input"
                  type="text"
                  value={userInput}
                  onChange={(e) => {
                    setUserInput(e.target.value);
                    if (lobbyError) setLobbyError(null);
                  }}
                  placeholder="Username (e.g. lichess)"
                  className="lm-input"
                />
                <button
                  type="submit"
                  disabled={!userInput.trim() || isSearchingUser}
                  className="lm-btn"
                >
                  {isSearchingUser ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  <span>Find</span>
                </button>
              </div>
            </form>

            {lobbyError && (
              <div className="lm-puzzle-banner lm-puzzle-banner--error lm-studio-span-2" role="alert">
                <X className="h-4 w-4 shrink-0" />
                <span>{lobbyError}</span>
              </div>
            )}
          </div>

          {userSearchLabel && userStudies.length > 0 && (
            <div className="lm-studio-user-results">
              <div className="lm-panel-header">
                <span>Studies by @{userSearchLabel}</span>
                <span className="lm-muted normal-case tracking-normal">
                  {userStudies.length} public
                </span>
              </div>
              <ul className="lm-bot-list lm-studio-user-list">
                {userStudies.slice(0, 20).map((item) => (
                  <li key={item.id} className="lm-bot-row">
                    <div className="lm-learn-icon">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="lm-bot-info">
                      <div className="lm-bot-name">
                        <span>{item.name}</span>
                        <span className="lm-rating">{item.id}</span>
                      </div>
                    </div>
                    <div className="lm-bot-meta">
                      <button
                        type="button"
                        disabled={loadingStudyId === item.id}
                        onClick={() => void openStudyById(item.id)}
                        className="lm-btn lm-btn-sm lm-btn-primary"
                      >
                        {loadingStudyId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span>Open</span>
                        )}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header !px-2">
            <div className="lm-tabs lm-tabs--flat lm-studio-cat-tabs">
              {STUDIO_CATEGORIES.map((cat) => {
                const active = categoryFilter === cat.id;
                const count =
                  cat.id === 'all'
                    ? CURATED_STUDIES.length
                    : CURATED_STUDIES.filter((s) => s.category === cat.id).length;
                if (cat.id !== 'all' && count === 0) return null;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`lm-tab ${active ? 'active' : ''}`}
                  >
                    <span>{cat.label}</span>
                    <span className="lm-count">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <ul className="lm-bot-list">
            {visibleCurated.map((item) => {
              const isLoading = loadingStudyId === item.id;
              const isCached = Boolean(getCachedStudyPgn(item.id, true));

              return (
                <li key={item.id} className="lm-bot-row">
                  <div className="lm-learn-icon lm-learn-icon--done">
                    {item.category === 'games' ? (
                      <Sparkles className="h-5 w-5" />
                    ) : (
                      <BookOpen className="h-5 w-5" />
                    )}
                  </div>

                  <div className="lm-bot-info">
                    <div className="lm-bot-name">
                      <span>{item.title}</span>
                      <span className="lm-rating">{item.level}</span>
                      {isCached && <span className="lm-learn-done-pill">Cached</span>}
                    </div>
                    <div className="lm-bot-desc">{item.description}</div>
                  </div>

                  <div className="lm-bot-meta">
                    <span className="lm-bot-style">
                      {item.defaultMode === 'interactive' ? 'Interactive' : 'Study'}
                    </span>
                    <button
                      type="button"
                      disabled={loadingStudyId !== null}
                      onClick={() => void openStudyById(item.id, { meta: item })}
                      className="lm-btn lm-btn-sm lm-btn-primary"
                    >
                      {isLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <BookOpen className="h-3.5 w-3.5" />
                      )}
                      <span>Open</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {recentStudies.length > 0 && (
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>Recently opened</span>
              <span className="lm-muted normal-case tracking-normal">
                {recentStudies.length} saved
              </span>
            </div>
            <ul className="lm-bot-list">
              {recentStudies.map((recent) => (
                <li key={recent.id} className="lm-bot-row">
                  <div className="lm-learn-icon">
                    <Layers className="h-4 w-4" />
                  </div>
                  <div className="lm-bot-info">
                    <div className="lm-bot-name">
                      <span>{recent.title}</span>
                      <span className="lm-rating">{recent.chaptersCount} ch</span>
                    </div>
                    <div className="lm-bot-desc">
                      {recent.author ? `By ${recent.author} · ` : ''}
                      Study ID: {recent.id}
                    </div>
                  </div>
                  <div className="lm-bot-meta">
                    <button
                      type="button"
                      disabled={loadingStudyId !== null}
                      onClick={() => void openStudyById(recent.id)}
                      className="lm-btn lm-btn-sm"
                    >
                      {loadingStudyId === recent.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <span>Continue</span>
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  const activeAdhocSnap =
    adhocBaseId !== null && adhocIndex >= 0 ? adhocSnaps[adhocIndex] : null;
  const displayedNode = wrongPreviewSnap ? null : altBranchPrompt?.node ?? activeNode;

  const lastMove = wrongPreviewSnap
    ? { from: wrongPreviewSnap.from, to: wrongPreviewSnap.to }
    : activeAdhocSnap
      ? { from: activeAdhocSnap.from, to: activeAdhocSnap.to }
      : displayedNode && displayedNode.from && displayedNode.to
        ? { from: displayedNode.from, to: displayedNode.to }
        : null;

  const lastMoveClassification: MoveClassification | null =
    mode === 'interactive'
      ? interactiveFeedback === 'wrong'
        ? 'blunder'
        : interactiveFeedback === 'correct' || interactiveCompleted
          ? 'best'
          : null
      : null;

  const activeShapes =
    adhocBaseId === null && !wrongPreviewSnap && displayedNode ? displayedNode.shapes : [];

  const activeCommentText =
    adhocBaseId !== null
      ? ''
      : wrongPreviewSnap
        ? 'Move not in the study line — try again.'
        : altBranchPrompt
          ? altBranchPrompt.node.comment ||
            (altBranchPrompt.isMistake
              ? `${altBranchPrompt.node.san} is marked as an inaccuracy/mistake in the study.`
              : `${altBranchPrompt.node.san} is a sideline in the study. Find the main move or explore this line.`)
          : [displayedNode?.startingComment, displayedNode?.comment]
              .filter(Boolean)
              .join('\n\n');

  const branchTrail = getTargetBranchPath(currentChapter, activeNode.id);

  const canStepBack =
    adhocBaseId !== null ? true : getParentNodeId(activeNode.id) !== null;
  const canStepForward =
    adhocBaseId !== null
      ? adhocIndex < adhocSnaps.length - 1
      : Boolean(
          activeNode.children[0] &&
            (mode === 'study' || revealedIds.has(activeNode.children[0].id))
        );

  const boardDisabled =
    currentChapter.isTextOnly ||
    (mode === 'interactive' &&
      (isAutoReplying ||
        interactiveCompleted ||
        wrongPreviewSnap !== null ||
        altBranchPrompt !== null));

  const hasNextChapter = chapterIndex < studio.chapters.length - 1;
  const hasPrevChapter = chapterIndex > 0;

  const completedCount = studio.chapters.filter((ch) =>
    isChapterCompleted(studio.id, ch.id)
  ).length;

  const matchPlayersSubtitle =
    currentChapter.white && currentChapter.black
      ? `${currentChapter.white}${currentChapter.whiteElo ? ` (${currentChapter.whiteElo})` : ''} vs ${currentChapter.black}${currentChapter.blackElo ? ` (${currentChapter.blackElo})` : ''}${currentChapter.result && currentChapter.result !== '*' ? ` · ${currentChapter.result}` : ''}`
      : studio.author
        ? `By ${studio.author}`
        : `Chapter ${chapterIndex + 1} of ${studio.chapters.length}`;

  return (
    <>
      <div className={`lm-game ${showEval && settings.showEvalBar ? '' : 'lm-game--no-eval'}`.trim()}>
        <div className="lm-game-main">
          <div className="lm-player">
            <div className="lm-player-left">
              <div className="lm-player-avatar">
                {mode === 'interactive' ? (
                  <GraduationCap className="h-4 w-4 text-[var(--green)]" />
                ) : (
                  <BookOpen className="h-4 w-4 text-[var(--text-muted)]" />
                )}
              </div>
              <div className="lm-player-info">
                <div className="lm-player-name-row">
                  <span className="lm-player-name">{currentChapter.name}</span>
                  <span className="lm-rating">
                    {chapterIndex + 1}/{studio.chapters.length}
                  </span>
                </div>
                <div className="lm-player-sub">{matchPlayersSubtitle}</div>
              </div>
            </div>

            <div className="lm-player-right">
              {!currentChapter.isTextOnly && (
                <div className="lm-seg lm-studio-mode-seg">
                  <button
                    type="button"
                    onClick={() => switchMode('study')}
                    className={mode === 'study' ? 'active' : ''}
                  >
                    Study
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('interactive')}
                    className={mode === 'interactive' ? 'active' : ''}
                  >
                    Interactive
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  clearTimers();
                  sessionRef.current += 1;
                  setStudio(null);
                }}
                className="lm-btn lm-btn-sm"
                title="All studies"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="lm-desktop-only">Studies</span>
              </button>
            </div>
          </div>

          <div
            className={`lm-panel lm-learn-mobile-prompt lm-studio-mobile-comment ${
              interactiveFeedback === 'wrong'
                ? 'lm-learn-mobile-prompt--error'
                : interactiveCompleted
                  ? 'lm-learn-mobile-prompt--success'
                  : ''
            }`.trim()}
          >
            <div className="lm-learn-mobile-prompt-text">
              {activeCommentText ? (
                <MarkdownComment text={activeCommentText} />
              ) : mode === 'interactive' ? (
                interactiveCompleted ? (
                  'Chapter line completed!'
                ) : (
                  `Find the study move for ${interactiveColor === 'w' ? 'White' : 'Black'}`
                )
              ) : (
                <span className="lm-muted">
                  {currentChapter.opening || 'Step through the moves or explore on the board.'}
                </span>
              )}
            </div>

            <div className="lm-learn-mobile-prompt-actions">
              {activeCommentText.length > 90 && (
                <button
                  type="button"
                  onClick={() => setIsNoteModalOpen(true)}
                  className="lm-mobile-live-btn"
                >
                  Read
                </button>
              )}
              {altBranchPrompt && (
                <>
                  <button
                    type="button"
                    onClick={handleDismissAltBranch}
                    className="lm-mobile-live-btn"
                  >
                    Undo
                  </button>
                  {altBranchPrompt.node.children.length > 0 && !altBranchPrompt.isMistake && (
                    <button
                      type="button"
                      onClick={handleFollowAltBranch}
                      className="lm-mobile-live-btn"
                    >
                      Explore
                    </button>
                  )}
                </>
              )}
              {adhocBaseId !== null && (
                <button
                  type="button"
                  onClick={() => selectNode(adhocBaseId)}
                  className="lm-mobile-live-btn"
                >
                  Mainline
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowEval((p) => !p)}
                className={`lm-icon-btn ${showEval ? 'lm-icon-btn--active' : ''}`}
                title="Toggle Stockfish eval"
                aria-label="Toggle Stockfish eval"
              >
                <Cpu className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!currentChapter.isTextOnly && (branchTrail.length > 0 || adhocSnaps.length > 0) && (
            <div className="lm-panel lm-learn-mobile-moves" aria-label="Study moves">
              <div className="lm-mobile-moves-scroll">
                {branchTrail.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => selectNode(node.id)}
                    className={`lm-var-move ${adhocBaseId === null && activeNode.id === node.id ? 'active' : ''}`}
                  >
                    {node.ply % 2 === 1 ? `${Math.ceil(node.ply / 2)}.` : ''}
                    {node.san}
                  </button>
                ))}
                {adhocSnaps.map((snap, idx) => (
                  <button
                    key={`adhoc-${idx}`}
                    type="button"
                    onClick={() => setAdhocIndex(idx)}
                    className={`lm-var-move ${adhocIndex === idx ? 'active' : ''}`}
                  >
                    {snap.san}
                  </button>
                ))}
              </div>
              <div className="lm-learn-mobile-nav">
                <button
                  type="button"
                  onClick={stepBackward}
                  disabled={!canStepBack}
                  className="lm-icon-btn"
                  aria-label="Previous move"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={stepForward}
                  disabled={!canStepForward}
                  className="lm-icon-btn"
                  aria-label="Next move"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div className="lm-board-row">
            {showEval && settings.showEvalBar && (
              <EvalBar evalInfo={effectiveEvalInfo} orientation={boardOrientation} />
            )}

            <div className="lm-board-holder">
              <ChessBoardPanel
                fen={displayedFen}
                playerColor={mode === 'interactive' ? interactiveColor : 'w'}
                boardOrientation={boardOrientation}
                disabled={boardDisabled}
                lastMove={lastMove}
                lastMoveClassification={lastMoveClassification}
                hint={hintState}
                boardShapes={activeShapes}
                onMove={mode === 'interactive' ? handleInteractiveBoardMove : handleStudyBoardMove}
                boardTheme={boardTheme}
                premovesEnabled={false}
                analysisMode={mode === 'study'}
                showCoordinates={settings.showCoordinates}
                pieceAnimation={settings.pieceAnimation}
                highlightLastMove={settings.highlightLastMove}
                autoQueen={settings.autoQueen}
              />
            </div>
          </div>

          <div className="lm-panel lm-toolbar">
            <div className="lm-toolbar-actions lm-toolbar-actions--studio">
              <button
                type="button"
                onClick={() => setIsChaptersModalOpen(true)}
                className="lm-btn lm-btn-sm"
                title="All chapters"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Chapters</span>
              </button>

              {mode === 'interactive' ? (
                <button
                  type="button"
                  onClick={handleInteractiveHint}
                  disabled={interactiveCompleted || activeNode.children.length === 0}
                  className="lm-btn lm-btn-sm"
                  title="Hint"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{hintState?.stage === 1 ? 'Arrow' : 'Hint'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stepBackward}
                  disabled={!canStepBack}
                  className="lm-btn lm-btn-sm"
                  title="Previous move"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Prev</span>
                </button>
              )}

              {mode === 'interactive' ? (
                interactiveCompleted && hasNextChapter ? (
                  <button
                    type="button"
                    onClick={() => selectChapter(chapterIndex + 1)}
                    className="lm-btn lm-btn-primary lm-btn-sm"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>Next ch.</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => resetChapterState(currentChapter, 'interactive', studio)}
                    className="lm-btn lm-btn-sm"
                    title="Restart chapter"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={stepForward}
                  disabled={!canStepForward}
                  className="lm-btn lm-btn-primary lm-btn-sm"
                  title="Next move"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="lm-btn lm-btn-sm"
                title="Flip board"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>Flip</span>
              </button>
            </div>
          </div>
        </div>

        <aside className="lm-game-side">
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span className="truncate">{studio.title}</span>
              <div className="lm-panel-header-actions">
                <span className="lm-rating normal-case tracking-normal">
                  {completedCount}/{studio.chapters.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void openStudyById(studio.id, {
                      targetChapterId: currentChapter.id,
                      defaultMode: mode,
                      forceRefresh: true,
                    })
                  }
                  disabled={isRefreshing}
                  className="lm-icon-btn"
                  title="Refresh from Lichess"
                  aria-label="Refresh from Lichess"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
                <a
                  href={getLichessStudyUrl(studio.id, currentChapter.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="lm-icon-btn"
                  title="Open on Lichess"
                  aria-label="Open on Lichess"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <div className="lm-panel-body lm-learn-card-body">
              <div className="lm-studio-chapter-bar">
                <button
                  type="button"
                  disabled={!hasPrevChapter}
                  onClick={() => selectChapter(chapterIndex - 1)}
                  className="lm-icon-btn"
                  title="Previous chapter"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <select
                  value={chapterIndex}
                  onChange={(e) => selectChapter(Number(e.target.value))}
                  className="lm-select !mt-0 !h-8 flex-1"
                  aria-label="Select chapter"
                >
                  {studio.chapters.map((ch, idx) => (
                    <option key={ch.id} value={idx}>
                      {idx + 1}. {ch.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={!hasNextChapter}
                  onClick={() => selectChapter(chapterIndex + 1)}
                  className="lm-icon-btn"
                  title="Next chapter"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {mode === 'interactive' && !currentChapter.isTextOnly && (
                <div className="lm-studio-side-switch">
                  <span className="lm-field-label">Practice side</span>
                  <div className="lm-seg">
                    <button
                      type="button"
                      onClick={() => {
                        setInteractiveColor('w');
                        setBoardOrientation('white');
                        setActiveNodeId('0');
                        setRevealedIds(new Set(['0']));
                        setInteractiveCompleted(false);
                        setAltBranchPrompt(null);
                      }}
                      className={interactiveColor === 'w' ? 'active' : ''}
                    >
                      White
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInteractiveColor('b');
                        setBoardOrientation('black');
                        setActiveNodeId('0');
                        setRevealedIds(new Set(['0']));
                        setInteractiveCompleted(false);
                        setAltBranchPrompt(null);
                      }}
                      className={interactiveColor === 'b' ? 'active' : ''}
                    >
                      Black
                    </button>
                  </div>
                </div>
              )}

              {interactiveCompleted && (
                <div className="lm-puzzle-banner lm-puzzle-banner--success">
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span>Chapter completed!</span>
                </div>
              )}

              {altBranchPrompt && (
                <div className="lm-learn-coach-actions">
                  <div
                    className={`lm-puzzle-banner ${
                      altBranchPrompt.isMistake ? 'lm-puzzle-banner--error' : ''
                    }`}
                  >
                    <span>{activeCommentText}</span>
                  </div>
                  <div className="lm-win-row">
                    <button
                      type="button"
                      onClick={handleDismissAltBranch}
                      className="lm-btn lm-btn-primary lm-btn-sm"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      <span>Try main line</span>
                    </button>
                    {altBranchPrompt.node.children.length > 0 && !altBranchPrompt.isMistake && (
                      <button
                        type="button"
                        onClick={handleFollowAltBranch}
                        className="lm-btn lm-btn-sm"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Follow line</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {!altBranchPrompt && activeCommentText && (
                <div className="lm-studio-comment-box">
                  <MarkdownComment text={activeCommentText} />
                </div>
              )}

              {!altBranchPrompt && !activeCommentText && (
                <div className="lm-muted text-xs">
                  {mode === 'interactive'
                    ? `Your turn (${interactiveColor === 'w' ? 'White' : 'Black'}). Find the move played in the study.`
                    : 'No annotation on this move. Use arrows or play freely on the board to analyze.'}
                </div>
              )}

              {adhocBaseId !== null && (
                <button
                  type="button"
                  onClick={() => selectNode(adhocBaseId)}
                  className="lm-btn lm-btn-sm lm-btn-block"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>Return to study line</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowEval((p) => !p)}
                className={`lm-btn lm-btn-sm lm-btn-block ${showEval ? 'lm-btn-primary' : ''}`}
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>{showEval ? 'Stockfish eval: On' : 'Analyze with Stockfish'}</span>
              </button>
            </div>
          </section>

          {!currentChapter.isTextOnly && (
            <section className="lm-panel lm-move-panel" aria-label="Study move tree">
              <div className="lm-panel-header">
                <span>Moves</span>
                <div className="lm-move-nav">
                  <button
                    type="button"
                    onClick={() => selectNode('0')}
                    disabled={activeNode.id === '0' && adhocBaseId === null}
                    className="lm-icon-btn"
                    title="Start position"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={stepBackward}
                    disabled={!canStepBack}
                    className="lm-icon-btn"
                    title="Previous move (←)"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={stepForward}
                    disabled={!canStepForward}
                    className="lm-icon-btn"
                    title="Next move (→)"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <StudyMoveTree
                root={currentChapter.root}
                activeNodeId={activeNode.id}
                onSelectNode={selectNode}
                visibleNodeIds={mode === 'interactive' ? revealedIds : null}
              />
            </section>
          )}
        </aside>
      </div>

      <Modal
        open={isChaptersModalOpen}
        onClose={() => setIsChaptersModalOpen(false)}
        label="Studio chapters"
        variant="wide"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">
            {studio.title} · {studio.chapters.length} chapters
          </h2>
          <button
            type="button"
            onClick={() => setIsChaptersModalOpen(false)}
            className="lm-icon-btn"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lm-dialog-body !p-0">
          <ul className="lm-bot-list">
            {studio.chapters.map((ch, idx) => {
              const active = idx === chapterIndex;
              const done = isChapterCompleted(studio.id, ch.id);
              return (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => selectChapter(idx)}
                    className={`lm-bot-row lm-learn-cat-row ${active ? 'lm-studio-ch-active' : ''}`}
                  >
                    <div className={`lm-learn-icon ${done ? 'lm-learn-icon--done' : ''}`}>
                      {done ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <span className="lm-learn-level-num">{idx + 1}</span>
                      )}
                    </div>
                    <div className="lm-bot-info">
                      <div className="lm-bot-name">
                        <span>{ch.name}</span>
                        {ch.isTextOnly && <span className="lm-rating">Intro</span>}
                        {ch.result && ch.result !== '*' && (
                          <span className="lm-rating">{ch.result}</span>
                        )}
                      </div>
                      <div className="lm-bot-desc">
                        {ch.white && ch.black
                          ? `${ch.white} vs ${ch.black}`
                          : ch.opening || `${ch.orientation} side`}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </Modal>

      <Modal
        open={isNoteModalOpen}
        onClose={() => setIsNoteModalOpen(false)}
        label="Chapter annotation"
      >
        <div className="lm-dialog-header">
          <h2 className="lm-dialog-title">{currentChapter.name}</h2>
          <button
            type="button"
            onClick={() => setIsNoteModalOpen(false)}
            className="lm-icon-btn"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="lm-dialog-body">
          <MarkdownComment text={activeCommentText} />
        </div>
      </Modal>
    </>
  );
}