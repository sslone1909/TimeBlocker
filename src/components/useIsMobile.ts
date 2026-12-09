import { useSyncExternalStore } from 'react';

// Matches Tailwind's md breakpoint: below 768px the app uses its phone layout.
const QUERY = '(max-width: 767px)';

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

export function isMobileNow() {
  return typeof window !== 'undefined' && window.matchMedia(QUERY).matches;
}

export function useIsMobile() {
  return useSyncExternalStore(subscribe, isMobileNow, () => false);
}
