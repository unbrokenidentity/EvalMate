import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { useI18n } from '../i18n/locales';
import type { EvalInfo, PositionSnapshot } from '../types/chess';
import type { GameVariant } from '../types/gameVariants';
import { buildPgn } from '../utils/pgn';
import { Modal } from './Modal';

interface ExportPgnModalProps {
  open: boolean;
  snapshots: PositionSnapshot[];
  evalTimeline: EvalInfo[] | null;
  canIncludeEval: boolean;
  isAnalyzing: boolean;
  progress: number;
  onAnalyze: () => void;
  whiteName: string;
  blackName: string;
  whiteElo?: string;
  blackElo?: string;
  resignedSide?: 'w' | 'b' | null;
  flaggedSide?: 'w' | 'b' | null;
  variant?: GameVariant;
  onClose: () => void;
}

export function ExportPgnModal({
  open,
  snapshots,
  evalTimeline,
  canIncludeEval,
  isAnalyzing,
  progress,
  onAnalyze,
  whiteName,
  blackName,
  whiteElo,
  blackElo,
  resignedSide = null,
  flaggedSide = null,
  variant,
  onClose,
}: ExportPgnModalProps) {
  const { t } = useI18n();
  const [includeTime, setIncludeTime] = useState(true);
  const [includeEval, setIncludeEval] = useState(false);
  const [copied, setCopied] = useState(false);
  const [date] = useState(() => new Date());
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const evalPending = includeEval && canIncludeEval && !evalTimeline;

  const pgn = useMemo(
    () =>
      buildPgn(
        snapshots,
        includeEval ? evalTimeline : null,
        { includeTime, includeEval },
        { whiteName, blackName, whiteElo, blackElo, date, resignedSide, flaggedSide, variant }
      ),
    [
      snapshots,
      evalTimeline,
      includeEval,
      includeTime,
      whiteName,
      blackName,
      whiteElo,
      blackElo,
      date,
      resignedSide,
      flaggedSide,
      variant,
    ]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pgn);
    } catch {
      textareaRef.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
  };

  const handleDownload = () => {
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'evalmate-game.pgn';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Modal open={open} onClose={onClose} label={t('Export PGN')} variant="wide">
      <div className="lm-dialog-header">
        <h2 className="lm-dialog-title">{t('Export PGN')}</h2>
        <button type="button" onClick={onClose} className="lm-icon-btn" aria-label={t('Close')}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="lm-dialog-body">
        <label className="lm-check-row">
          <input
            type="checkbox"
            checked={includeTime}
            onChange={(e) => setIncludeTime(e.target.checked)}
          />
          <span>
            <strong>{t('Time spent on each move')}</strong>
            <small>{t('Adds an elapsed time comment after every move.')}</small>
          </span>
        </label>

        <label className="lm-check-row">
          <input
            type="checkbox"
            checked={includeEval}
            disabled={!canIncludeEval}
            onChange={(e) => setIncludeEval(e.target.checked)}
          />
          <span>
            <strong>{t('Engine evaluation after each move')}</strong>
            <small>
              {canIncludeEval
                ? t('Stockfish score from the White point of view.')
                : t('Available after the game ends.')}
            </small>
          </span>
        </label>

        {evalPending && (
          <div className="lm-pgn-note">
            {isAnalyzing ? (
              <>
                <div className="lm-progress flex-1">
                  <div className="lm-progress-bar" style={{ width: `${progress}%` }} />
                </div>
                <span className="lm-mono">{progress}%</span>
              </>
            ) : (
              <button type="button" onClick={onAnalyze} className="lm-btn lm-btn-sm">
                {t('Analyze game')}
              </button>
            )}
          </div>
        )}

        <textarea
          ref={textareaRef}
          readOnly
          value={pgn}
          className="lm-pgn-preview"
          spellCheck={false}
        />
      </div>

      <div className="lm-dialog-footer">
        <button type="button" onClick={handleDownload} disabled={evalPending} className="lm-btn">
          <Download className="h-4 w-4" />
          <span>{t('Download')}</span>
        </button>
        <button
          type="button"
          onClick={handleCopy}
          disabled={evalPending}
          className="lm-btn lm-btn-primary"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          <span>{copied ? t('Copied') : t('Copy')}</span>
        </button>
      </div>
    </Modal>
  );
}