import { useEffect, useState } from 'react';
import {
  BarChart3,
  Clock,
  Compass,
  Mail,
  Pencil,
  Settings,
  Upload,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useI18n } from '../i18n/locales';

interface MorePageProps {
  onOpenSettings: () => void;
  onOpenImport: () => void;
  onOpenOpenings: () => void;
  onOpenAnalysis: () => void;
}

interface MoreItem {
  id: string;
  label: string;
  icon: LucideIcon;
  action?: () => void;
}

interface MoreGroup {
  title: string;
  items: MoreItem[];
}

export function MorePage({ onOpenSettings, onOpenImport, onOpenOpenings, onOpenAnalysis }: MorePageProps) {
  const { t } = useI18n();
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const groups: MoreGroup[] = [
    {
      title: 'Tools',
      items: [
        { id: 'import-pgn', label: 'Import PGN', icon: Upload, action: onOpenImport },
        { id: 'analysis-board', label: 'Analysis board', icon: BarChart3, action: onOpenAnalysis },
        { id: 'openings', label: 'Openings', icon: Compass, action: onOpenOpenings },
        { id: 'board-editor', label: 'Board editor', icon: Pencil },
        { id: 'clock', label: 'Clock', icon: Clock },
      ],
    },
    {
      title: 'Community',
      items: [
        { id: 'players', label: 'Players', icon: Users },
        { id: 'friends', label: 'Friends', icon: Users },
      ],
    },
    {
      title: 'Account',
      items: [
        { id: 'profile', label: 'Profile', icon: User },
        { id: 'inbox', label: 'Inbox', icon: Mail },
        { id: 'settings', label: 'Settings', icon: Settings, action: onOpenSettings },
      ],
    },
  ];

  return (
    <div className="lm-more">
      {notice && (
        <div className="lm-more-toast" role="status">
          {notice}
        </div>
      )}

      {groups.map((group) => (
        <section key={group.title} className="lm-more-group">
          <h2 className="lm-more-title">{t(group.title)}</h2>
          <div className="lm-panel lm-more-card">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.action) {
                      item.action();
                    } else {
                      setNotice(t('{label} - coming soon', { label: t(item.label) }));
                    }
                  }}
                  className="lm-more-row"
                >
                  <Icon className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
                  <span className="lm-more-row-label">{t(item.label)}</span>
                  {!item.action && <span className="lm-more-soon">{t('Soon')}</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}