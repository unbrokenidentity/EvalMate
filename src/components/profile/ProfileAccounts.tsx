import { useState } from 'react';
import {
  ChevronDown,
  Clock,
  Flame,
  Link2,
  Loader2,
  RefreshCw,
  Sun,
  Timer,
  Unlink,
  Zap,
} from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type {
  AccountRatings,
  ChessPlatform,
  LinkedAccount,
  TimeClass,
} from '../../types/profile';
import { formatSyncTime, platformName, timeClassLabel } from '../../utils/profileFormat';
import { PlatformBadge, ProfileAvatar } from './PlatformBadge';

interface ProfileAccountsProps {
  accounts: LinkedAccount[];
  syncing: Partial<Record<ChessPlatform, boolean>>;
  errors: Partial<Record<ChessPlatform, string | null>>;
  onConnect: (platform: ChessPlatform) => void;
  onRefresh: (platform: ChessPlatform) => void;
  onUnlink: (platform: ChessPlatform) => void;
  showHeading?: boolean;
}

const PLATFORMS: ChessPlatform[] = ['lichess', 'chesscom'];

const RATING_FIELDS: Array<{
  key: keyof AccountRatings;
  timeClass: TimeClass;
  Icon: typeof Zap;
}> = [
  { key: 'bullet', timeClass: 'bullet', Icon: Zap },
  { key: 'blitz', timeClass: 'blitz', Icon: Flame },
  { key: 'rapid', timeClass: 'rapid', Icon: Timer },
  { key: 'classical', timeClass: 'classical', Icon: Clock },
  { key: 'daily', timeClass: 'daily', Icon: Sun },
];

export function ProfileAccounts({
  accounts,
  syncing,
  errors,
  onConnect,
  onRefresh,
  onUnlink,
  showHeading = true,
}: ProfileAccountsProps) {
  const { lang, t } = useI18n();
  const [isOpen, setIsOpen] = useState(true);
  const expanded = showHeading ? isOpen : true;

  return (
    <section className="lm-profile-accounts">
      {showHeading && (
        <h2 className="lm-profile-section-title lm-profile-accounts-heading">
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            aria-expanded={expanded}
            aria-controls="profile-linked-accounts"
            className="lm-profile-accounts-toggle"
          >
            <span>{t('Linked accounts')}</span>
            <ChevronDown
              className={`lm-profile-accounts-chevron ${expanded ? 'is-open' : ''}`}
              aria-hidden="true"
            />
          </button>
        </h2>
      )}
      <div
        id="profile-linked-accounts"
        className={`lm-profile-accounts-collapse ${expanded ? 'is-open' : ''}`}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="lm-profile-accounts-collapse-inner">
          <div className="lm-profile-accounts-grid">
        {PLATFORMS.map((platform) => {
          const account = accounts.find((item) => item.platform === platform);
          const isSyncing = Boolean(syncing[platform]);
          const error = errors[platform];

          if (!account) {
            return (
              <article key={platform} className="lm-panel lm-profile-account lm-profile-account--empty">
                <div className="lm-profile-account-empty-body">
                  <div className="lm-profile-account-empty-icon">
                    <Link2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="lm-profile-account-empty-title">
                      {t('Connect {platform}', { platform: platformName(platform) })}
                    </h3>
                    <p className="lm-profile-account-empty-sub">
                      {t('Import your games and review them with Stockfish 19.')}
                    </p>
                  </div>
                </div>
                {error && (
                  <div className="lm-profile-alert" role="alert">
                    {error}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onConnect(platform)}
                  className="lm-btn lm-btn-sm lm-btn-primary"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>{t('Connect')}</span>
                </button>
              </article>
            );
          }

          const ratingItems = RATING_FIELDS.flatMap(({ key, timeClass, Icon }) => {
            const value = account.ratings[key];
            if (typeof value !== 'number' || value <= 0) return [];
            return [[timeClassLabel(timeClass), value, Icon] as const];
          });

          return (
            <article key={platform} className="lm-panel lm-profile-account">
              <div className="lm-profile-account-top">
                <ProfileAvatar
                  platform={account.platform}
                  name={account.displayName}
                  username={account.username}
                  avatarUrl={account.avatarUrl}
                  size="md"
                />
                <div className="lm-profile-account-info">
                  <div className="lm-profile-account-name-row">
                    <a
                      href={account.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lm-profile-account-name"
                    >
                      {account.displayName}
                    </a>
                    {account.title && (
                      <span className="lm-profile-account-title">{account.title}</span>
                    )}
                  </div>
                  <div className="lm-profile-account-meta">
                    <PlatformBadge platform={platform} />
                    <span className="lm-profile-account-username">@{account.username}</span>
                  </div>
                </div>
                <div className="lm-profile-account-actions lm-profile-account-actions--icons">
                  <button
                    type="button"
                    onClick={() => onRefresh(platform)}
                    disabled={isSyncing}
                    className="lm-icon-btn"
                    title={t('Refresh')}
                    aria-label={t('Refresh')}
                  >
                    {isSyncing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUnlink(platform)}
                    disabled={isSyncing}
                    className="lm-icon-btn"
                    title={t('Unlink')}
                    aria-label={t('Unlink')}
                  >
                    <Unlink className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {ratingItems.length > 0 ? (
                <div className="lm-profile-ratings">
                  {ratingItems.map(([label, value, Icon]) => (
                    <div key={label} className="lm-profile-rating">
                      <div className="lm-profile-rating-top">
                        <Icon className="h-3.5 w-3.5" />
                        <span className="lm-profile-rating-label">{label}</span>
                      </div>
                      <span className="lm-profile-rating-value">{value}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="lm-profile-account-empty-ratings">{t('No rated games yet.')}</div>
              )}

              {error && (
                <div className="lm-profile-alert" role="alert">
                  {error}
                </div>
              )}

              <div className="lm-profile-account-footer">
                <span className="lm-profile-synced">
                  {t('Synced {time}', {
                    time: formatSyncTime(account.lastSyncedAt, lang),
                  })}
                </span>
              </div>
            </article>
          );
        })}
          </div>
        </div>
      </div>
    </section>
  );
}
