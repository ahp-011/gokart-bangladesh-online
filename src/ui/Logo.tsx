import { LOGO, LOGO_SIZE } from '@/game/brand';

export const NAME = 'GoKart Bangladesh';

/** The page heading: the wordmark, read out as the company's name. */
export function Logo() {
  return (
    <h1 className="logo">
      <svg viewBox={`0 0 ${LOGO_SIZE.w} ${LOGO_SIZE.h}`} role="img" aria-label={NAME}><path d={LOGO} fillRule="evenodd" /></svg>
    </h1>
  );
}
