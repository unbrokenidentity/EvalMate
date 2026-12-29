import { BrandMark } from './BrandMark';

interface SplashScreenProps {
  progress: number;
  closing: boolean;
}

export function SplashScreen({ closing }: SplashScreenProps) {
  return (
    <div
      className={`lm-splash ${closing ? 'lm-splash--closing' : ''}`}
      role="status"
      aria-live="polite"
      aria-busy={!closing}
    >
      <div className="lm-splash-card">
        <BrandMark size={72} animated="slash" className="lm-splash-mark" />
        <div className="lm-splash-brand">evalmate</div>
      </div>
    </div>
  );
}
