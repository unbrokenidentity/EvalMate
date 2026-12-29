import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, X } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { ChessPlatform } from '../../types/profile';
import { platformName } from '../../utils/profileFormat';
import { Modal } from '../Modal';

interface ProfileConnectModalProps {
  open: boolean;
  initialPlatform?: ChessPlatform;
  onClose: () => void;
  onConnect: (platform: ChessPlatform, username: string) => Promise<void>;
}

const PLATFORMS: ChessPlatform[] = ['lichess', 'chesscom'];

export function ProfileConnectModal({
  open,
  initialPlatform = 'lichess',
  onClose,
  onConnect,
}: ProfileConnectModalProps) {
  const { t } = useI18n();
  const [platform, setPlatform] = useState<ChessPlatform>(initialPlatform);
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPlatform(initialPlatform);
    setUsername('');
    setError(null);
    setSubmitting(false);
  }, [initialPlatform, open]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await onConnect(platform, username);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not connect account.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} label={t('Connect account')} variant="compact">
      <div className="lm-dialog-header">
        <h2 className="lm-dialog-title">{t('Connect account')}</h2>
        <button
          type="button"
          onClick={onClose}
          className="lm-icon-btn"
          aria-label={t('Close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form className="lm-dialog-body lm-profile-connect" onSubmit={(e) => void handleSubmit(e)}>
        <p className="lm-profile-connect-sub">{t('Connect Chess.com or Lichess')}</p>

        <div
          className="lm-seg lm-profile-connect-tabs"
          role="tablist"
          aria-label={t('Choose platform')}
        >
          {PLATFORMS.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={platform === item}
              className={platform === item ? 'active' : ''}
              disabled={submitting}
              onClick={() => {
                setPlatform(item);
                setError(null);
              }}
            >
              {platformName(item)}
            </button>
          ))}
        </div>

        <label className="lm-profile-connect-field">
          <span className="lm-field-label">
            {t('Public username on {platform}', { platform: platformName(platform) })}
          </span>
          <input
            type="text"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              if (error) setError(null);
            }}
            placeholder={t('e.g. MagnusCarlsen')}
            className="lm-input"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            disabled={submitting}
          />
        </label>

        <p className="lm-profile-connect-hint">
          {t('No password needed. EvalMate loads only public profile and games data.')}
        </p>

        {error && (
          <div className="lm-profile-alert" role="alert">
            {error}
          </div>
        )}

        <div className="lm-profile-connect-actions">
          <button type="button" onClick={onClose} className="lm-btn" disabled={submitting}>
            {t('Cancel')}
          </button>
          <button type="submit" className="lm-btn lm-btn-primary" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{submitting ? t('Connecting…') : t('Connect')}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
