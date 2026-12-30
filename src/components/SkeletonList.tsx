interface SkeletonListProps {
  rows?: number;
  withAvatar?: boolean;
}

export function SkeletonList({ rows = 6, withAvatar = true }: SkeletonListProps) {
  return (
    <ul className="lm-bot-list" aria-busy="true">
      {Array.from({ length: rows }, (_, idx) => (
        <li key={idx} className="lm-bot-row lm-skeleton-row">
          {withAvatar && <div className="lm-skeleton lm-skeleton-avatar" />}
          <div className="lm-skeleton-body">
            <div className="lm-skeleton lm-skeleton-title" />
            <div className="lm-skeleton lm-skeleton-sub" />
          </div>
          <div className="lm-skeleton lm-skeleton-pill" />
        </li>
      ))}
    </ul>
  );
}