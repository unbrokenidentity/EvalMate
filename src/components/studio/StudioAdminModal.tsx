import { KeyRound, Loader2, X } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import { STUDIO_CATEGORIES } from '../../studio/catalog';
import type { StudioCategoryId, StudioDefaultMode } from '../../types/studio';
import { Modal } from '../Modal';
import { SelectPicker } from '../SelectPicker';

interface StudioAdminModalProps {
  open: boolean;
  onClose: () => void;
  adminKey: string;
  onChangeAdminKey: (value: string) => void;
  adminUrlsText: string;
  onChangeAdminUrlsText: (value: string) => void;
  adminUsername: string;
  onChangeAdminUsername: (value: string) => void;
  adminCategory: StudioCategoryId | 'auto';
  onChangeAdminCategory: (value: StudioCategoryId | 'auto') => void;
  adminDefaultMode: StudioDefaultMode | 'auto';
  onChangeAdminDefaultMode: (value: StudioDefaultMode | 'auto') => void;
  adminLevel: string;
  onChangeAdminLevel: (value: string) => void;
  adminSkipExisting: boolean;
  onChangeAdminSkipExisting: (value: boolean) => void;
  isImportingAdmin: boolean;
  adminStatus: { ok: boolean; text: string } | null;
  onSubmit: (e: React.FormEvent) => void;
}

export function StudioAdminModal({
  open,
  onClose,
  adminKey,
  onChangeAdminKey,
  adminUrlsText,
  onChangeAdminUrlsText,
  adminUsername,
  onChangeAdminUsername,
  adminCategory,
  onChangeAdminCategory,
  adminDefaultMode,
  onChangeAdminDefaultMode,
  adminLevel,
  onChangeAdminLevel,
  adminSkipExisting,
  onChangeAdminSkipExisting,
  isImportingAdmin,
  adminStatus,
  onSubmit,
}: StudioAdminModalProps) {
  const { t } = useI18n();

  return (
    <Modal
      open={open}
      onClose={onClose}
      label={t('Import studies to database')}
      variant="wide"
    >
      <div className="lm-dialog-header">
        <h2 className="lm-dialog-title">{t('Import Lichess Studies to MongoDB')}</h2>
        <button
          type="button"
          onClick={onClose}
          className="lm-icon-btn"
          aria-label={t('Close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={onSubmit}>
        <div className="lm-dialog-body lm-puzzle-filters">
          <div>
            <label className="lm-field-label" htmlFor="admin-key-input">
              {t('Admin Key (ADMIN_KEY in server/.env)')}
            </label>
            <div className="lm-studio-input-row mt-1.5">
              <input
                id="admin-key-input"
                type="password"
                value={adminKey}
                onChange={(e) => onChangeAdminKey(e.target.value)}
                placeholder={t('Enter admin key')}
                className="lm-input"
              />
            </div>
          </div>

          <div>
            <label className="lm-field-label" htmlFor="admin-urls-textarea">
              {t('Lichess Study URLs or IDs (one per line)')}
            </label>
            <textarea
              id="admin-urls-textarea"
              value={adminUrlsText}
              onChange={(e) => onChangeAdminUrlsText(e.target.value)}
              placeholder={'https://lichess.org/study/iCORwmvf\nhttps://lichess.org/study/8jeA0WqK\nhttps://lichess.org/study/Hzjha2b5'}
              className="lm-import-textarea mt-1.5"
              spellCheck={false}
            />
          </div>

          <div>
            <label className="lm-field-label" htmlFor="admin-user-import">
              {t('Or import all public studies of a Lichess author (optional)')}
            </label>
            <input
              id="admin-user-import"
              type="text"
              value={adminUsername}
              onChange={(e) => onChangeAdminUsername(e.target.value)}
              placeholder={t('Lichess username')}
              className="lm-input mt-1.5 w-full"
            />
          </div>

          <div className="lm-studio-import-grid">
            <div>
              <span className="lm-field-label">{t('Category')}</span>
              <SelectPicker
                value={adminCategory}
                options={[
                  { value: 'auto', label: t('Auto (detect from PGN)') },
                  ...STUDIO_CATEGORIES.filter((c) => c.id !== 'all').map((c) => ({
                    value: c.id,
                    label: t(c.label),
                  })),
                ]}
                onChange={(v) => onChangeAdminCategory(v as StudioCategoryId | 'auto')}
                ariaLabel={t('Category')}
                className="lm-select"
              />
            </div>

            <div>
              <span className="lm-field-label">{t('Default mode')}</span>
              <SelectPicker
                value={adminDefaultMode}
                options={[
                  { value: 'auto', label: t('Auto (detect from PGN)') },
                  { value: 'study', label: t('Study (read & step)') },
                  { value: 'interactive', label: t('Interactive (guess moves)') },
                ]}
                onChange={(v) => onChangeAdminDefaultMode(v as StudioDefaultMode | 'auto')}
                ariaLabel={t('Default mode')}
                className="lm-select"
              />
            </div>
          </div>

          <div>
            <label className="lm-field-label" htmlFor="admin-level">
              {t('Level badge')}
            </label>
            <input
              id="admin-level"
              type="text"
              value={adminLevel}
              onChange={(e) => onChangeAdminLevel(e.target.value)}
              placeholder={t('Beginner – Club / Master Games')}
              className="lm-input mt-1.5 w-full"
            />
          </div>

          <label className="lm-check-row !py-1">
            <input
              type="checkbox"
              checked={adminSkipExisting}
              onChange={(e) => onChangeAdminSkipExisting(e.target.checked)}
            />
            <span>
              <strong>{t('Skip studies already in DB')}</strong>
              <small>{t('Uncheck to force-refresh existing studies from Lichess.')}</small>
            </span>
          </label>

          {adminStatus && (
            <div
              className={`lm-puzzle-banner ${
                adminStatus.ok ? 'lm-puzzle-banner--success' : 'lm-puzzle-banner--error'
              }`}
            >
              <span>{adminStatus.text}</span>
            </div>
          )}
        </div>

        <div className="lm-dialog-footer">
          <button type="button" onClick={onClose} className="lm-btn">
            {t('Close')}
          </button>
          <button
            type="submit"
            disabled={isImportingAdmin}
            className="lm-btn lm-btn-primary"
          >
            {isImportingAdmin ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <KeyRound className="h-4 w-4" />
            )}
            <span>{isImportingAdmin ? t('Importing…') : t('Start Import')}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}