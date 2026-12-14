import {
  BookOpen,
  Download,
  Layers,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import type { useStudioCatalog } from '../../hooks/useStudioCatalog';
import { useI18n } from '../../i18n/locales';
import { STUDIO_CATEGORIES } from '../../studio/catalog';
import type { CuratedStudyMeta, RecentStudioEntry, StudioDefaultMode } from '../../types/studio';
import { parseLichessStudyInput } from '../../utils/lichessApi';
import { hasCachedStudy } from '../../utils/studioCache';
import { StudioAdminModal } from './StudioAdminModal';

type CatalogState = ReturnType<typeof useStudioCatalog>;

interface StudioLobbyProps {
  catalog: CatalogState;
  loadingStudyId: string | null;
  recentStudies: RecentStudioEntry[];
  onOpenStudy: (
    studyId: string,
    options?: {
      targetChapterId?: string;
      defaultMode?: StudioDefaultMode;
      forceRefresh?: boolean;
      meta?: CuratedStudyMeta;
    }
  ) => void;
}

export function StudioLobby({
  catalog,
  loadingStudyId,
  recentStudies,
  onOpenStudy,
}: StudioLobbyProps) {
  const { t } = useI18n();

  const {
    catalogItems,
    catalogTotal,
    catalogPage,
    catalogTotalPages,
    isCatalogLoading,
    isBackendOffline,
    categoryFilter,
    setCategoryFilter,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    urlInput,
    setUrlInput,
    userInput,
    setUserInput,
    userStudies,
    userSearchLabel,
    isSearchingUser,
    lobbyError,
    setLobbyError,
    isAdminOpen,
    setIsAdminOpen,
    adminKey,
    setAdminKey,
    adminUrlsText,
    setAdminUrlsText,
    adminUsername,
    setAdminUsername,
    adminCategory,
    setAdminCategory,
    adminDefaultMode,
    setAdminDefaultMode,
    adminLevel,
    setAdminLevel,
    adminSkipExisting,
    setAdminSkipExisting,
    isImportingAdmin,
    adminStatus,
    setAdminStatus,
    offlineRecords,
    offlineOnly,
    setOfflineOnly,
    downloadingStudyId,
    offlineMap,
    loadCatalog,
    handleDownloadStudy,
    handleRemoveOfflineStudy,
    handleSearchUserStudies,
    handleAdminImportSubmit,
  } = catalog;

  const handleOpenFromUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLichessStudyInput(urlInput);
    if (!parsed) {
      setLobbyError(
        t('Paste a valid Lichess study URL (e.g. https://lichess.org/study/iCORwmvf) or 8-character ID.')
      );
      return;
    }
    onOpenStudy(parsed.studyId, { targetChapterId: parsed.chapterId });
  };

  return (
    <>
      <div className="lm-learn lm-studio-lobby">
        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Studio Library')}</span>
            <div className="lm-panel-header-actions">
              <span className="lm-muted normal-case tracking-normal">
                {isBackendOffline
                  ? offlineRecords.length > 0
                    ? t('Offline ({count})', { count: offlineRecords.length })
                    : t('Offline fallback')
                  : t('{count} courses', { count: catalogTotal })}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAdminStatus(null);
                  setIsAdminOpen(true);
                }}
                className="lm-btn lm-btn-sm"
                title={t('Import studies to MongoDB')}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('Import to DB')}</span>
              </button>
            </div>
          </div>

          <div className="lm-lobby-top">
            <div className="min-w-0 flex-1">
              <h1 className="lm-lobby-title">{t('Chess Studies')}</h1>
              <p className="lm-lobby-sub">
                {t('Browse annotated games, opening repertoires, and interactive lines stored in your database - or open any public Lichess study by link or username.')}
              </p>
            </div>
          </div>
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header !px-2 lm-studio-catalog-head">
            <div className="lm-tabs lm-tabs--flat lm-studio-cat-tabs">
              {STUDIO_CATEGORIES.map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`lm-tab ${active ? 'active' : ''}`}
                  >
                    <span>{t(cat.label)}</span>
                  </button>
                );
              })}
            </div>

            <div className="lm-studio-catalog-filters">
              <div className="lm-studio-search-wrap">
                <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('Search title, author, tags...')}
                  className="lm-studio-search-input"
                  aria-label={t('Search studies')}
                />
              </div>
              <button
                type="button"
                onClick={() => setOfflineOnly((prev) => !prev)}
                className={`lm-btn lm-btn-sm ${offlineOnly ? 'lm-btn-primary' : ''}`}
                title={t('Show only downloaded offline courses')}
                aria-pressed={offlineOnly}
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t('Offline ({count})', { count: offlineRecords.length })}</span>
              </button>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'popular' | 'recent' | 'title')}
                className="lm-select !mt-0 !h-8 !w-auto"
                aria-label={t('Sort studies')}
              >
                <option value="popular">{t('Popular')}</option>
                <option value="recent">{t('Newest')}</option>
                <option value="title">{t('A–Z')}</option>
              </select>
            </div>
          </div>

          {isBackendOffline && !offlineOnly && (
            <div className="lm-puzzle-banner mx-4 mt-3 justify-between">
              <div className="flex items-center gap-2">
                <WifiOff className="h-4 w-4 shrink-0 text-[var(--amber)]" />
                <span>
                  {t('No internet connection - showing only downloaded and cached courses.')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void loadCatalog(1, false)}
                className="lm-btn lm-btn-sm"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t('Retry')}</span>
              </button>
            </div>
          )}

          {isCatalogLoading && catalogItems.length === 0 ? (
            <div className="lm-empty gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t('Loading studies…')}</span>
            </div>
          ) : catalogItems.length === 0 ? (
            <div className="lm-empty flex-col gap-2 py-8">
              <span>
                {offlineOnly
                  ? t('No offline courses downloaded yet.')
                  : isBackendOffline
                    ? t('No internet connection. Download or open courses while online to study them offline.')
                    : t('No studies found.')}
              </span>
              {offlineOnly ? (
                <button
                  type="button"
                  onClick={() => setOfflineOnly(false)}
                  className="lm-btn lm-btn-sm lm-btn-primary"
                >
                  <span>{t('Browse all courses')}</span>
                </button>
              ) : (
                !isBackendOffline && (
                  <button
                    type="button"
                    onClick={() => setIsAdminOpen(true)}
                    className="lm-btn lm-btn-sm lm-btn-primary"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('Import first studies')}</span>
                  </button>
                )
              )}
            </div>
          ) : (
            <ul className="lm-bot-list">
              {catalogItems.map((item) => {
                const isLoading = loadingStudyId === item.id;
                const isOffline = offlineMap.has(item.id);
                const isCached = !isOffline && hasCachedStudy(item.id);
                const isDownloading = downloadingStudyId === item.id;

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
                        {item.chaptersCount ? (
                          <span className="lm-rating">{t('{count} ch', { count: item.chaptersCount })}</span>
                        ) : null}
                        {isOffline ? (
                          <span className="lm-learn-done-pill">{t('Offline')}</span>
                        ) : (
                          isCached && <span className="lm-learn-done-pill">{t('Cached')}</span>
                        )}
                      </div>
                      <div className="lm-bot-desc">{item.description}</div>
                    </div>

                    <div className="lm-bot-meta">
                      <span className="lm-bot-style">
                        {item.defaultMode === 'interactive' ? t('Interactive') : t('Study')}
                      </span>
                      {isOffline ? (
                        <button
                          type="button"
                          onClick={() => void handleRemoveOfflineStudy(item.id)}
                          className="lm-icon-btn lm-icon-btn--active"
                          title={t('Remove offline copy')}
                          aria-label={t('Remove offline copy')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={downloadingStudyId !== null}
                          onClick={() => void handleDownloadStudy(item)}
                          className="lm-icon-btn"
                          title={t('Download for offline')}
                          aria-label={t('Download for offline')}
                        >
                          {isDownloading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={loadingStudyId !== null}
                        onClick={() => onOpenStudy(item.id, { meta: item })}
                        className="lm-btn lm-btn-sm lm-btn-primary"
                      >
                        {isLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <BookOpen className="h-3.5 w-3.5" />
                        )}
                        <span>{t('Open')}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {catalogPage < catalogTotalPages && (
            <div className="flex justify-center border-t border-[var(--border)] p-3">
              <button
                type="button"
                disabled={isCatalogLoading}
                onClick={() => void loadCatalog(catalogPage + 1, true)}
                className="lm-btn lm-btn-sm"
              >
                {isCatalogLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                <span>
                  {t('Load more ({loaded} / {total})', {
                    loaded: catalogItems.length,
                    total: catalogTotal,
                  })}
                </span>
              </button>
            </div>
          )}
        </section>

        <section className="lm-panel">
          <div className="lm-panel-header">
            <span>{t('Open directly from Lichess')}</span>
            <span className="lm-muted normal-case tracking-normal">
              {t('URL, Study ID or Username')}
            </span>
          </div>

          <div className="lm-panel-body lm-studio-import-grid">
            <form onSubmit={handleOpenFromUrl} className="lm-studio-form">
              <label className="lm-field-label" htmlFor="studio-url-input">
                {t('Study link or ID')}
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
                  <span>{t('Open')}</span>
                </button>
              </div>
            </form>

            <form onSubmit={(e) => void handleSearchUserStudies(e)} className="lm-studio-form">
              <label className="lm-field-label" htmlFor="studio-user-input">
                {t('Find by Lichess username')}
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
                  placeholder={t('Username (e.g. lichess)')}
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
                  <span>{t('Find')}</span>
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
                <span>{t('Studies by @{user}', { user: userSearchLabel })}</span>
                <span className="lm-muted normal-case tracking-normal">
                  {t('{count} public', { count: userStudies.length })}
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
                        onClick={() => onOpenStudy(item.id)}
                        className="lm-btn lm-btn-sm lm-btn-primary"
                      >
                        {loadingStudyId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span>{t('Open')}</span>
                        )}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {recentStudies.length > 0 && (
          <section className="lm-panel">
            <div className="lm-panel-header">
              <span>{t('Recently opened')}</span>
              <span className="lm-muted normal-case tracking-normal">
                {t('{count} saved', { count: recentStudies.length })}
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
                      <span className="lm-rating">{t('{count} ch', { count: recent.chaptersCount })}</span>
                    </div>
                    <div className="lm-bot-desc">
                      {recent.author ? `${t('By {author}', { author: recent.author })} · ` : ''}
                      {t('Study ID: {id}', { id: recent.id })}
                    </div>
                  </div>
                  <div className="lm-bot-meta">
                    <button
                      type="button"
                      disabled={loadingStudyId !== null}
                      onClick={() => onOpenStudy(recent.id)}
                      className="lm-btn lm-btn-sm"
                    >
                      {loadingStudyId === recent.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <span>{t('Continue')}</span>
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <StudioAdminModal
        open={isAdminOpen}
        onClose={() => setIsAdminOpen(false)}
        adminKey={adminKey}
        onChangeAdminKey={setAdminKey}
        adminUrlsText={adminUrlsText}
        onChangeAdminUrlsText={setAdminUrlsText}
        adminUsername={adminUsername}
        onChangeAdminUsername={setAdminUsername}
        adminCategory={adminCategory}
        onChangeAdminCategory={setAdminCategory}
        adminDefaultMode={adminDefaultMode}
        onChangeAdminDefaultMode={setAdminDefaultMode}
        adminLevel={adminLevel}
        onChangeAdminLevel={setAdminLevel}
        adminSkipExisting={adminSkipExisting}
        onChangeAdminSkipExisting={setAdminSkipExisting}
        isImportingAdmin={isImportingAdmin}
        adminStatus={adminStatus}
        onSubmit={(e) => void handleAdminImportSubmit(e)}
      />
    </>
  );
}