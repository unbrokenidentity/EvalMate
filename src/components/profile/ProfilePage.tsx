import { Link2, User } from 'lucide-react';
import { useI18n } from '../../i18n/locales';
import type { BoardTheme, PieceSetId } from '../../types/chess';
import type {
  ChessPlatform,
  LinkedAccount,
  ProfileGameFilters,
  StoredProfileGame,
} from '../../types/profile';
import type { PhaseAccuracySummary } from '../../utils/playerInsights';
import { ProfileAccounts } from './ProfileAccounts';
import { ProfileGamesList } from './ProfileGamesList';
import { ProfileProgressCards } from './ProfileProgressCards';
import { PlayerInsightsPanel } from './PlayerInsightsPanel';
import { PlatformIcon, ProfileAvatar } from './PlatformBadge';

interface ProfilePageProps {
  accounts: LinkedAccount[];
  syncing: Partial<Record<ChessPlatform, boolean>>;
  errors: Partial<Record<ChessPlatform, string | null>>;
  onConnect: (platform: ChessPlatform) => void;
  onRefresh: (platform: ChessPlatform) => void;
  onRefreshAll: () => void;
  onUnlink: (platform: ChessPlatform) => void;
  totalGames: number;
  filteredGames: StoredProfileGame[];
  allGames: StoredProfileGame[];
  phaseAccuracy?: PhaseAccuracySummary | null;
  filters: ProfileGameFilters;
  onChangeFilters: (next: ProfileGameFilters) => void;
  isLoading: boolean;
  isLoadingMore: boolean;
  canLoadMore: boolean;
  feedError: string | null;
  onSelectGame: (uid: string) => void;
  onLoadMore: () => void;
  boardTheme: BoardTheme;
  pieceSetId: PieceSetId;
}

export function ProfilePage({
  accounts,
  syncing,
  errors,
  onConnect,
  onRefresh,
  onRefreshAll,
  onUnlink,
  totalGames,
  filteredGames,
  allGames,
  phaseAccuracy = null,
  filters,
  onChangeFilters,
  isLoading,
  isLoadingMore,
  canLoadMore,
  feedError,
  onSelectGame,
  onLoadMore,
  boardTheme,
  pieceSetId,
}: ProfilePageProps) {
  const { t } = useI18n();
  const primary = accounts[0] ?? null;
  const nextPlatform: ChessPlatform = accounts.some((account) => account.platform === 'lichess')
    ? 'chesscom'
    : 'lichess';

  return (
    <div className="lm-learn lm-profile-page lm-tab-enter">
      <section className="lm-panel lm-profile-header-card">
        <div className="lm-lobby-top lm-profile-hero lm-profile-hero--compact">
          {primary ? (
            <ProfileAvatar
              platform={primary.platform}
              name={primary.displayName}
              username={primary.username}
              avatarUrl={primary.avatarUrl}
              size="lg"
            />
          ) : (
            <span className="lm-profile-avatar lm-profile-avatar--lg lm-profile-avatar--empty">
              <User className="h-6 w-6" />
            </span>
          )}
          <div className="lm-profile-hero-body">
            <div className="lm-profile-hero-name-row">
              <h1 className="lm-lobby-title">{primary ? primary.displayName : t('Profile')}</h1>
              {primary?.title && (
                <span className="lm-profile-account-title">{primary.title}</span>
              )}
            </div>
            {accounts.length > 0 ? (
              <div className="lm-profile-hero-accounts">
                {accounts.map((account) => (
                  <span key={account.platform} className="lm-profile-hero-account">
                    <PlatformIcon platform={account.platform} />
                    <span className="lm-profile-account-username">@{account.username}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="lm-lobby-sub">
                {t(
                  'Connect Chess.com or Lichess to import your games and review them with Stockfish 19.'
                )}
              </p>
            )}
          </div>
          {accounts.length < 2 && (
            <button
              type="button"
              onClick={() => onConnect(nextPlatform)}
              className="lm-btn lm-btn-sm lm-btn-primary lm-profile-hero-cta"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>
                {accounts.length > 0 ? t('Connect another account') : t('Connect account')}
              </span>
            </button>
          )}
        </div>
        <ProfileProgressCards />
      </section>

      <ProfileAccounts
        accounts={accounts}
        syncing={syncing}
        errors={errors}
        onConnect={onConnect}
        onRefresh={onRefresh}
        onUnlink={onUnlink}
      />

      <PlayerInsightsPanel
        games={allGames}
        phaseAccuracy={phaseAccuracy}
        onSelectGame={onSelectGame}
        onSelectOpening={(name, side) =>
          onChangeFilters({ ...filters, search: name, side })
        }
        onSelectTimeClass={(tc) =>
          onChangeFilters({ ...filters, timeClass: tc })
        }
      />

      <ProfileGamesList
        hasAccounts={accounts.length > 0}
        totalGames={totalGames}
        filteredGames={filteredGames}
        filters={filters}
        onChangeFilters={onChangeFilters}
        isLoading={isLoading}
        isLoadingMore={isLoadingMore}
        canLoadMore={canLoadMore}
        error={feedError}
        onSelectGame={onSelectGame}
        onLoadMore={onLoadMore}
        onConnect={() => onConnect(nextPlatform)}
        onRefresh={onRefreshAll}
        isRefreshing={accounts.some((account) => Boolean(syncing[account.platform]))}
        boardTheme={boardTheme}
        pieceSetId={pieceSetId}
      />
    </div>
  );
}
