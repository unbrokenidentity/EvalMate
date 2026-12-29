import { useState } from 'react';
import type { ChessPlatform } from '../../types/profile';
import { platformName } from '../../utils/profileFormat';

export function PlatformIcon({
  platform,
  className = '',
}: {
  platform: ChessPlatform;
  className?: string;
}) {
  if (platform === 'lichess') {
    return (
      <svg
        viewBox="0 0 24 24"
        className={`lm-platform-svg lm-platform-svg--lichess ${className}`.trim()}
        aria-hidden="true"
        focusable="false"
      >
        <path
          fill="currentColor"
          d="M10.457 6.161a.237.237 0 0 0-.296.165c-.8 2.785 2.819 5.579 5.214 7.428.653.504 1.216.939 1.591 1.292 1.745 1.642 2.564 2.851 2.733 3.178a.24.24 0 0 0 .275.122c.047-.013 4.726-1.3 3.934-4.574a.257.257 0 0 0-.023-.06L18.204 3.407 18.93.295a.24.24 0 0 0-.262-.293c-1.7.201-3.115.435-4.5 1.425-4.844-.323-8.718.9-11.213 3.539C.334 7.737-.246 11.515.085 14.128c.763 5.655 5.191 8.631 9.081 9.532.993.229 1.974.34 2.923.34 3.344 0 6.297-1.381 7.946-3.85a.24.24 0 0 0-.372-.3c-3.411 3.527-9.002 4.134-13.296 1.444-4.485-2.81-6.202-8.41-3.91-12.749C4.741 4.221 8.801 2.362 13.888 3.31c.056.01.115 0 .165-.029l.335-.197c.926-.546 1.961-1.157 2.873-1.279l-.694 1.993a.243.243 0 0 0 .02.202l6.082 10.192c-.193 2.028-1.706 2.506-2.226 2.611-.287-.645-.814-1.364-2.306-2.803-.422-.407-1.21-.941-2.124-1.56-2.364-1.601-5.937-4.02-5.391-5.984a.239.239 0 0 0-.165-.295z"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 20 20"
      className={`lm-platform-svg lm-platform-svg--chesscom ${className}`.trim()}
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M10.0007 2.0001a2.5667 2.5667 0 0 0-2.5833 2.5639A2.56 2.56 0 0 0 8.4874 6.646l-1.86 1.2334c0 0.4147 0.096 0.7427 0.2893 1.0993H8.554c-0.0093 0.1633-0.0093 0.366-0.0093 0.6167 0 0.0167 0.002 0.032 0.004 0.0473-0.0427 0.902-0.338 2.3147-2.4133 3.8946-0.544 0.4167-0.9487 0.9967-1.204 1.6887a0.22 0.22 0 0 0-0.03 0.056 5.416 5.416 0 0 0-0.26 1.6773c0 0.0667 0.144 1.0407 5.3586 1.0407s5.3586-0.9733 5.3587-1.0407c0-1.4847-0.5493-2.6987-1.4934-3.422-2.6893-2.0533-2.3907-3.8267-2.4293-4.5586h1.6387c0.1933-0.3567 0.2893-0.6847 0.2893-1.0993l-1.86-1.224a2.5733 2.5733 0 0 0 1.0693-2.082A2.582 2.582 0 0 0 10.964 2.1834c-0.0027-0.0013-0.0067 0.0027-0.01 0.0027A2.5067 2.5067 0 0 0 10.0007 2.0001Z"
      />
    </svg>
  );
}

interface PlatformBadgeProps {
  platform: ChessPlatform;
  iconOnly?: boolean;
  className?: string;
}

export function PlatformBadge({
  platform,
  iconOnly = false,
  className = '',
}: PlatformBadgeProps) {
  const label = platformName(platform);
  if (iconOnly) {
    return (
      <span
        className={`lm-platform-icon-pill lm-platform-icon-pill--${platform} ${className}`.trim()}
        title={label}
        aria-label={label}
      >
        <PlatformIcon platform={platform} />
      </span>
    );
  }

  return (
    <span className={`lm-platform-badge lm-platform-badge--${platform} ${className}`.trim()}>
      <PlatformIcon platform={platform} />
      <span>{label}</span>
    </span>
  );
}

interface ProfileAvatarProps {
  platform: ChessPlatform;
  name?: string;
  username?: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function ProfileAvatar({
  platform,
  name,
  username,
  avatarUrl,
  size = 'md',
  className = '',
}: ProfileAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl;
  const source = name?.trim() || username?.trim() || '?';
  const initial = source.charAt(0).toUpperCase();

  return (
    <span
      className={`lm-profile-avatar lm-profile-avatar--${size} lm-profile-avatar--${platform} ${className}`.trim()}
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(avatarUrl ?? null)}
        />
      ) : (
        <span className="lm-profile-avatar-fallback" aria-hidden="true">
          {initial}
        </span>
      )}
    </span>
  );
}
