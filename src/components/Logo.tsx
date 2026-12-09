// Listen to Signal brand: a waveform where one clear spike rises out of the noise

export function LogoMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#7c3aed" />
      <polyline
        points="4,16 7,16 8.5,14 10,18 11.5,15 13,17 14.5,16 16,6 18,26 19.5,16 21,15 22.5,17 24,16 28,16"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const SIZES = {
  sm: { mark: 'w-5 h-5', text: 'text-sm' },
  md: { mark: 'w-7 h-7', text: 'text-lg' },
  lg: { mark: 'w-9 h-9', text: 'text-2xl' },
};

export function Logo({ size = 'md' }: { size?: keyof typeof SIZES }) {
  const s = SIZES[size];
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark className={`${s.mark} flex-shrink-0`} />
      <span className={`${s.text} font-bold tracking-tight text-slate-900 whitespace-nowrap`}>
        Listen to <span className="text-purple-600">Signal</span>
      </span>
    </span>
  );
}
