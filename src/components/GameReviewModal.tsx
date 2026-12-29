import { ChevronLeft, ChevronRight, Eye, List, RefreshCw, RotateCcw, X } from 'lucide-react';
import { useMemo, useState, type MouseEvent } from 'react';
import { useI18n } from '../i18n/locales';
import type {
  EvalInfo,
  GameReviewReport,
  MoveClassification,
  PositionSnapshot,
} from '../types/chess';
import { getClassificationMeta, getGamePhase } from '../utils/moveEvaluation';
import { formatSan } from '../utils/notation';
import { BrandMark } from './BrandMark';
import { Modal } from './Modal';
import { MoveBadge } from './MoveBadge';

interface GameReviewModalProps {
  open: boolean;
  isAnalyzing: boolean;
  progress: number;
  currentPly: number;
  totalPlies: number;
  report: GameReviewReport | null;
  whiteName: string;
  whiteElo?: string;
  blackName: string;
  blackElo?: string;
  secondaryActionLabel?: string;
  snapshots?: PositionSnapshot[];
  currentViewPly?: number;
  onSelectPly?: (ply: number) => void;
  onShowBestMove?: (ply: number) => void;
  onPlayRefutation?: (ply: number) => void;
  onReanalyze?: () => void;
  onClose: () => void;
  onPlayAgain: () => void;
}

interface MistakeItem {
  ply: number;
  classification: MoveClassification;
  playedSan: string | null;
  bestMoveSan: string | null;
  reason: string | null;
  refutationPv: string[];
}



const MARKED_CLASSIFICATIONS: ReadonlySet<MoveClassification> = new Set([
  'brilliant',
  'great',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

const MISTAKE_CLASSIFICATIONS: ReadonlySet<MoveClassification> = new Set([
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

function EvalSparkline({
  evals,
  classifications,
  currentPly,
  onSelectPly,
  onClose,
  snapshots,
  middlegamePly,
  endgamePly,
}: {
  evals: EvalInfo[];
  classifications?: Array<MoveClassification | null>;
  currentPly?: number;
  onSelectPly?: (ply: number) => void;
  onClose?: () => void;
  snapshots?: PositionSnapshot[];
  middlegamePly?: number | null;
  endgamePly?: number | null;
}) {
  const { t } = useI18n();
  const [hoveredPly, setHoveredPly] = useState<number | null>(null);
  const { linePath, areaPath, points } = useMemo(() => {
    if (evals.length === 0) return { linePath: '', areaPath: '', points: [] };

    const width = 420;
    const height = 74;

    const toY = (ev: EvalInfo) => {
      if (ev.type === 'mate') {
        return ev.value > 0 ? 4 : height - 4;
      }
      const pawns = ev.value / 100;
      const pct = 50 + 50 * (2 / (1 + Math.exp(-0.38 * pawns)) - 1);
      const clamped = Math.min(96, Math.max(4, pct));
      return height - (clamped / 100) * height;
    };

    const pts = evals.map((ev, idx) => {
      const x = evals.length === 1 ? width / 2 : (idx / (evals.length - 1)) * width;
      const y = toY(ev);
      return { x, y };
    });

    const line = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${width},${height} L0,${height} Z`;
    return { linePath: line, areaPath: area, points: pts };
  }, [evals]);

  if (evals.length < 2) return null;

  const hoverIndex = hoveredPly ?? null;
  const hoverX = hoverIndex !== null && points[hoverIndex] ? points[hoverIndex].x : undefined;
  const hoverSnap = hoverIndex !== null ? snapshots?.[hoverIndex] : null;
  const hoverEval = hoverIndex !== null ? evals[hoverIndex] : null;
  const hoverLabel =
    hoverIndex !== null
      ? `${hoverSnap?.san ? `${Math.floor((hoverIndex + 1) / 2)}.${hoverIndex % 2 === 0 ? '.. ' : ' '}${hoverSnap.san}` : `#${hoverIndex}`}${
          hoverEval
            ? ` · ${hoverEval.type === 'mate' ? `M${hoverEval.value}` : `${(hoverEval.value / 100).toFixed(1)}`}`
            : ''
        }`
      : null;

  const currentX =
    currentPly !== undefined && currentPly >= 0 && currentPly < evals.length
      ? points[currentPly]?.x
      : undefined;

  const pickIndex = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    return Math.round(ratio * (evals.length - 1));
  };

  const handleClick = (event: MouseEvent<SVGSVGElement>) => {
    if (!onSelectPly) return;
    onSelectPly(pickIndex(event));
    onClose?.();
  };

  return (
    <div className="lm-graph">
      <div className="lm-graph-head">
        <span>{hoverLabel ?? t('Evaluation graph')}</span>
        <span>{t('White ↑ · Black ↓')}</span>
      </div>
      <svg
        viewBox="0 0 420 74"
        onClick={handleClick}
        onMouseMove={(event) => setHoveredPly(pickIndex(event))}
        onMouseLeave={() => setHoveredPly(null)}
        className={`lm-graph-svg ${onSelectPly ? 'lm-graph-clickable' : ''}`.trim()}
        role={onSelectPly ? 'button' : undefined}
        aria-label={onSelectPly ? t('Evaluation graph') : undefined}
      >
        <line x1="0" y1="37" x2="420" y2="37" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="3 3" />
        {middlegamePly !== undefined && middlegamePly !== null && points[middlegamePly] && (
          <>
            <line x1={points[middlegamePly].x} y1="2" x2={points[middlegamePly].x} y2="72" stroke="rgba(255,255,255,0.22)" strokeWidth="1" strokeDasharray="3 3" />
            <text x={points[middlegamePly].x + 3} y="10" fontSize="8" fill="rgba(255,255,255,0.62)">M</text>
          </>
        )}
        {endgamePly !== undefined && endgamePly !== null && points[endgamePly] && (
          <>
            <line x1={points[endgamePly].x} y1="2" x2={points[endgamePly].x} y2="72" stroke="rgba(255,255,255,0.22)" strokeWidth="1" strokeDasharray="3 3" />
            <text x={points[endgamePly].x + 3} y="10" fontSize="8" fill="rgba(255,255,255,0.62)">E</text>
          </>
        )}
        <path d={areaPath} fill="var(--graph-white, #f4f4f5)" opacity="0.92" />
        <path
          d={linePath}
          fill="none"
          stroke="rgba(34,197,94,0.9)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {points.map((p, idx) => {
          const cls = classifications?.[idx];
          if (!cls || !MARKED_CLASSIFICATIONS.has(cls)) return null;
          const meta = getClassificationMeta(cls);
          return (
            <circle
              key={idx}
              cx={p.x}
              cy={p.y}
              r={cls === 'blunder' || cls === 'brilliant' ? 3.4 : 2.6}
              fill={meta.color}
              stroke="rgba(0,0,0,0.25)"
              strokeWidth="0.8"
            />
          );
        })}
        {hoverX !== undefined && (
          <line x1={hoverX} y1="2" x2={hoverX} y2="72" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
        )}
        {currentX !== undefined && (
          <line x1={currentX} y1="2" x2={currentX} y2="72" stroke="var(--text-muted)" strokeWidth="1" strokeDasharray="2 2" />
        )}
      </svg>
    </div>
  );
}

export function GameReviewModal({
  open,
  isAnalyzing,
  progress,
  currentPly,
  totalPlies,
  report,
  whiteName,
  whiteElo,
  blackName,
  blackElo,
  secondaryActionLabel = 'Play again',
  snapshots,
  currentViewPly,
  onSelectPly,
  onShowBestMove,
  onPlayRefutation,
  onReanalyze,
  onClose,
  onPlayAgain,
}: GameReviewModalProps) {
  const { t } = useI18n();
  const localizeActor = (name: string) =>
    name === 'You' || name === 'White' || name === 'Black' ? t(name) : name;

  const [mistakeState, setMistakeState] = useState<{
    open: boolean;
    report: GameReviewReport | null;
    active: boolean;
    index: number;
  }>({ open: false, report: null, active: false, index: 0 });
  const stateMatches = mistakeState.open === open && mistakeState.report === report;
  const isMistakeReview = stateMatches && mistakeState.active;
  const mistakeIndex = stateMatches ? mistakeState.index : 0;
  const updateMistake = (patch: { active?: boolean; index?: number }) =>
    setMistakeState({
      open,
      report,
      active: patch.active ?? isMistakeReview,
      index: patch.index ?? mistakeIndex,
    });

  const mistakes = useMemo<MistakeItem[]>(() => {
    if (!report) return [];
    const list: MistakeItem[] = [];
    for (let i = 1; i < report.classifications.length; i++) {
      const cls = report.classifications[i];
      if (!cls || !MISTAKE_CLASSIFICATIONS.has(cls)) continue;
      list.push({
        ply: i,
        classification: cls,
        playedSan: snapshots?.[i]?.san ?? null,
        bestMoveSan: report.bestMovesSan[i] ?? null,
        reason: report.reasons[i] ?? null,
        refutationPv: report.refutationPvs[i] ?? snapshots?.[i]?.refutationPv ?? [],
      });
    }
    return list;
  }, [report, snapshots]);

  const formatAcc = (acc: number | null) => (acc === null ? '-' : acc.toFixed(1) + '%');
  const safeMistakeIndex = Math.min(mistakeIndex, Math.max(0, mistakes.length - 1));
  const currentMistake = mistakes[safeMistakeIndex] ?? null;
  const phaseRows = [
    { key: 'opening', label: 'Opening' },
    { key: 'middlegame', label: 'Middlegame' },
    { key: 'endgame', label: 'Endgame' },
  ] as const;
  const coreOrder: MoveClassification[] = ['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'miss', 'blunder', 'excellent', 'good', 'book'];

  const phaseBounds = useMemo(() => {
    let middlegame: number | null = null;
    let endgame: number | null = null;
    if (!snapshots || snapshots.length < 2) return { middlegame, endgame };
    for (let i = 1; i < snapshots.length; i++) {
      const prev = snapshots[i - 1];
      if (!prev) continue;
      const phase = getGamePhase(i, prev.fen);
      if (phase === 'middlegame' && middlegame === null) middlegame = i;
      if (phase === 'endgame' && endgame === null) endgame = i;
    }
    return { middlegame, endgame };
  }, [snapshots]);

  const coachVerdict = useMemo(() => {
    if (!report) return '';
    const whiteAcc = report.white.accuracy ?? 0;
    const blackAcc = report.black.accuracy ?? 0;
    const lead = whiteAcc === blackAcc ? null : whiteAcc > blackAcc ? whiteName : blackName;
    const leadBy = Math.abs(whiteAcc - blackAcc);
    const totalMistakes = report.white.counts.mistake + report.white.counts.blunder + report.white.counts.miss + report.black.counts.mistake + report.black.counts.blunder + report.black.counts.miss;
    if (totalMistakes === 0) return t('Clean game. Both sides kept the position under control.');
    if (lead && leadBy >= 8) return t('{player} played the more accurate game and converted the key moments.', { player: localizeActor(lead) });
    if (lead && leadBy >= 3) return t('{player} was slightly more accurate in the critical moments.', { player: localizeActor(lead) });
    return t('A close game. The result was decided by a few key mistakes.');
  }, [blackName, report, t, whiteName]);

  const jumpToFirstClassification = (classification: MoveClassification, side: 'w' | 'b') => {
    if (!report || !onSelectPly) return;
    for (let i = 1; i < report.classifications.length; i++) {
      if (report.classifications[i] !== classification) continue;
      const prev = snapshots?.[i - 1];
      const mover: 'w' | 'b' = prev?.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      if (mover !== side) continue;
      onSelectPly(i);
      onClose();
      return;
    }
  };

  return (
    <Modal open={open} onClose={onClose} label={t('Game review')} variant="wide">
      {isAnalyzing || !report ? (
        <div className="lm-dialog-body">
          <div className="lm-analyzing">
            <div className="lm-analyzing-icon">
              <BrandMark size={30} animated="pulse" />
            </div>
            <div>
              <h2 className="lm-dialog-title">{t('Reviewing game')}</h2>
              <p className="lm-review-sub">
                {totalPlies > 0
                  ? t('Evaluating move {current} of {total} with Stockfish 19…', {
                      current: Math.max(1, currentPly),
                      total: totalPlies,
                    })
                  : t('Preparing evaluation…')}
              </p>
            </div>
            <div className="flex w-full max-w-sm flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="lm-muted">{t('Progress')}</span>
                <span className="lm-mono">{progress}%</span>
              </div>
              <div className="lm-progress">
                <div className="lm-progress-bar" style={{ width: progress + '%' }} />
              </div>
            </div>
            <button type="button" onClick={onClose} className="lm-btn lm-btn-ghost">
              {t('Cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="lm-review lm-review-dialog">
          <div className="lm-dialog-header">
            <div className="lm-review-head">
              <div>
                <h2 className="lm-review-title">
                  {t('Game review · {result}', { result: t(report.resultTitle) })}
                </h2>
                <p className="lm-review-sub">{t(report.resultSubtitle)}</p>
              </div>
              <div className="lm-review-head-actions">
                {onReanalyze && (
                  <button type="button" onClick={onReanalyze} className="lm-icon-btn" aria-label={t('Re-analyze')} title={t('Re-analyze')}>
                    <RefreshCw className="h-4 w-4" />
                  </button>
                )}
                <button type="button" onClick={onClose} className="lm-icon-btn" aria-label={t('Close')}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="lm-review-body flex flex-col gap-3.5 px-4 pb-4">
            {isMistakeReview ? (
              <div className="lm-review-mistake">
                {currentMistake ? (
                  <>
                    <div className="lm-review-mistake-head">
                      <span className="lm-muted">{t('Mistake {current} of {total}', { current: safeMistakeIndex + 1, total: mistakes.length })}</span>
                      <span className="lm-muted">{safeMistakeIndex + 1} / {mistakes.length}</span>
                    </div>
                    <div className="lm-eval-note-main">
                      <MoveBadge classification={currentMistake.classification} />
                      <span className="lm-san">{currentMistake.playedSan ? formatSan(currentMistake.playedSan, false) : '#' + currentMistake.ply}</span>
                      <span className="lm-muted">· {t(getClassificationMeta(currentMistake.classification).label)}</span>
                    </div>
                    {currentMistake.bestMoveSan && <div className="lm-eval-reason">{t('Best was {move}', { move: currentMistake.bestMoveSan })}</div>}
                    {currentMistake.reason && <div className="lm-eval-reason">{currentMistake.reason}</div>}
                    <div className="lm-eval-actions">
                      <button type="button" className="lm-btn lm-btn-sm" onClick={() => { onSelectPly?.(currentMistake.ply); onClose(); }}><Eye className="h-3.5 w-3.5" /><span>{t('Show on board')}</span></button>
                      {currentMistake.bestMoveSan && onShowBestMove && <button type="button" className="lm-btn lm-btn-sm" onClick={() => { onShowBestMove(currentMistake.ply); onClose(); }}><span>{t('Play best move')}</span></button>}
                      {currentMistake.refutationPv.length > 0 && onPlayRefutation && <button type="button" className="lm-btn lm-btn-sm" onClick={() => { onPlayRefutation(currentMistake.ply); onClose(); }}><span>{t('Play variation')}</span></button>}
                    </div>
                    <div className="lm-eval-actions">
                      <button type="button" className="lm-btn lm-btn-sm" disabled={safeMistakeIndex <= 0} onClick={() => updateMistake({ index: Math.max(0, safeMistakeIndex - 1) })}><ChevronLeft className="h-3.5 w-3.5" /><span>{t('Previous mistake')}</span></button>
                      <button type="button" className="lm-btn lm-btn-sm" disabled={safeMistakeIndex >= mistakes.length - 1} onClick={() => updateMistake({ index: Math.min(mistakes.length - 1, safeMistakeIndex + 1) })}><span>{t('Next mistake')}</span><ChevronRight className="h-3.5 w-3.5" /></button>
                    </div>
                  </>
                ) : (
                  <div className="lm-empty py-4">{t('No mistakes found')}</div>
                )}
                <button type="button" className="lm-btn lm-btn-secondary" onClick={() => updateMistake({ active: false })}>{t('Finish')}</button>
              </div>
            ) : (
              <>
                <div className="lm-review-coach">
                  <div className="lm-review-coach-icon"><BrandMark size={22} /></div>
                  <div className="lm-review-coach-body">
                    <div className="lm-review-coach-text">{coachVerdict}</div>
                    {report.openingName && <div className="lm-review-coach-tag">{report.openingName}</div>}
                  </div>
                </div>

                <div className="lm-review-err-strip">
                  {(['w', 'b'] as const).map((side) => {
                    const sideReport = side === 'w' ? report.white : report.black;
                    const name = side === 'w' ? whiteName : blackName;
                    const acc = side === 'w' ? report.white.accuracy : report.black.accuracy;
                    const items: MoveClassification[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];
                    return (
                      <div className="lm-review-err-side" key={side}>
                        <div className="lm-review-err-head">
                          <span className="lm-review-err-name">{localizeActor(name)}</span>
                          <span className="lm-review-err-acc">{formatAcc(acc)}</span>
                        </div>
                        <div className="lm-review-err-badges">
                          {items.map((cls) => {
                            const count = sideReport.counts[cls];
                            const meta = getClassificationMeta(cls);
                            return (
                              <button
                                key={cls}
                                type="button"
                                className={'lm-review-err-badge ' + (count === 0 ? 'is-empty' : '')}
                                onClick={() => jumpToFirstClassification(cls, side)}
                                disabled={count === 0 || !onSelectPly}
                                title={t(meta.label)}
                              >
                                <MoveBadge classification={cls} size="sm" />
                                <span style={count > 0 ? { color: meta.color } : undefined}>{count}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <EvalSparkline
                  evals={report.evalTimeline}
                  classifications={report.classifications}
                  currentPly={currentViewPly}
                  onSelectPly={onSelectPly}
                  onClose={onClose}
                  snapshots={snapshots}
                  middlegamePly={phaseBounds.middlegame}
                  endgamePly={phaseBounds.endgame}
                />

                <div className="lm-review-sheet">
                  <div className="lm-review-players">
                    <div className="lm-review-player">
                      <div className="lm-review-player-name">{localizeActor(whiteName)}</div>
                      <div className="lm-review-player-meta">{t('White')}{whiteElo ? ' · ' + whiteElo : ''}</div>
                    </div>
                    <div className="lm-review-players-mid">{t('Accuracy')}</div>
                    <div className="lm-review-player lm-review-player--right">
                      <div className="lm-review-player-name">{localizeActor(blackName)}</div>
                      <div className="lm-review-player-meta">{t('Black')}{blackElo ? ' · ' + blackElo : ''}</div>
                    </div>
                  </div>

                  <div className="lm-review-acc-row">
                    <div className={'lm-review-acc-pill ' + ((report.white.accuracy ?? 0) >= (report.black.accuracy ?? 0) ? 'is-strong' : '')}>{formatAcc(report.white.accuracy)}</div>
                    <div className="lm-review-acc-mid">{t('Accuracy')}</div>
                    <div className={'lm-review-acc-pill ' + ((report.black.accuracy ?? 0) >= (report.white.accuracy ?? 0) ? 'is-strong' : '')}>{formatAcc(report.black.accuracy)}</div>
                  </div>

                  {coreOrder.map((classification) => {
                    const meta = getClassificationMeta(classification);
                    const wCount = report.white.counts[classification];
                    const bCount = report.black.counts[classification];
                    const bad = classification === 'inaccuracy' || classification === 'mistake' || classification === 'miss' || classification === 'blunder';
                    return (
                      <div className="lm-review-cls-row" key={classification}>
                        <button type="button" className={'lm-review-cls-btn ' + (wCount === 0 ? 'is-empty' : '')} style={bad && wCount > 0 ? { color: meta.color } : undefined} onClick={() => jumpToFirstClassification(classification, 'w')} disabled={wCount === 0 || !onSelectPly}>{wCount}</button>
                        <div className="lm-review-cls-label"><MoveBadge classification={classification} /><span>{t(meta.label)}</span></div>
                        <button type="button" className={'lm-review-cls-btn ' + (bCount === 0 ? 'is-empty' : '')} style={bad && bCount > 0 ? { color: meta.color } : undefined} onClick={() => jumpToFirstClassification(classification, 'b')} disabled={bCount === 0 || !onSelectPly}>{bCount}</button>
                      </div>
                    );
                  })}

                  <div className="lm-review-metric-row">
                    <span className="lm-review-pill">{report.white.gameRating ?? '—'}</span>
                    <span className="lm-muted">{t('Game rating')}</span>
                    <span className="lm-review-pill">{report.black.gameRating ?? '—'}</span>
                  </div>

                  <div className="lm-review-phases">
                    {phaseRows.map((phase) => {
                      const wPhase = report.phases.white[phase.key];
                      const bPhase = report.phases.black[phase.key];
                      return (
                        <div className="lm-review-phase-card" key={phase.key}>
                          <div className="lm-review-phase-name">{t(phase.label)}</div>
                          <div className="lm-review-phase-vals">
                            <span className={wPhase.moves === 0 ? 'lm-faint' : ''}>{formatAcc(wPhase.accuracy)}</span>
                            <span className="lm-review-phase-sep">/</span>
                            <span className={bPhase.moves === 0 ? 'lm-faint' : ''}>{formatAcc(bPhase.accuracy)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lm-review-actions">
                  <button type="button" className="lm-btn lm-btn-primary lm-review-actions-main" onClick={onClose}>
                    <Eye className="h-4 w-4" />
                    <span>{t('Inspect moves')}</span>
                  </button>
                  <div className={'lm-review-actions-row' + (mistakes.length === 0 ? ' lm-review-actions-row--single' : '')}>
                    {mistakes.length > 0 && (
                      <button type="button" className="lm-btn lm-btn-secondary" onClick={() => updateMistake({ active: true, index: 0 })}>
                        <List className="h-4 w-4" />
                        <span>{t('Review mistakes')} ({mistakes.length})</span>
                      </button>
                    )}
                    <button type="button" className="lm-btn lm-btn-secondary" onClick={onPlayAgain}>
                      <RotateCcw className="h-4 w-4" />
                      <span>{t(secondaryActionLabel)}</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
