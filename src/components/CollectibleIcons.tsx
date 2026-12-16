export type CollectibleIconKind =
  | 'carrot'
  | 'carrots'
  | 'golden_carrot'
  | 'goldenCarrots'
  | 'berry'
  | 'berries'
  | 'mushroom'
  | 'mushrooms'
  | 'clover'
  | 'clovers';

interface IconProps {
  className?: string;
}

export function CarrotIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {/* Leafy green crown */}
      <path
        d="M12 7 C10 3, 7 2, 7.5 4.5 C8 6, 10 6.5, 11 7 Z"
        fill="#2ea84f"
      />
      <path
        d="M12 7 C12 2.5, 12 1.5, 12.5 2.5 C13 3.5, 12.6 6, 12.2 7 Z"
        fill="#3dc763"
      />
      <path
        d="M12.5 7 C14.5 3.2, 17 2.4, 16.6 4.8 C16.2 6.2, 14 6.6, 13 7 Z"
        fill="#259142"
      />
      {/* Plump tapered carrot body */}
      <path
        d="M7.5 8.5 C7.5 6.8, 16.5 6.8, 16.5 8.5 C16.5 12.2, 13.8 20.5, 12 22 C10.2 20.5, 7.5 12.2, 7.5 8.5 Z"
        fill="#ff7a1f"
        stroke="#b84304"
        strokeWidth="1.2"
      />
      {/* Highlight & ridges */}
      <path d="M9.6 10.5 L12.5 10.5" stroke="#ffb36b" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M11 14 L13.8 14" stroke="#d95809" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M10.8 17 L12.8 17" stroke="#d95809" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

export function GoldenCarrotIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {/* Leafy crown */}
      <path d="M12 7 C10 3, 7 2, 7.5 4.5 C8 6, 10 6.5, 11 7 Z" fill="#32b856" />
      <path d="M12 7 C12 2.5, 12 1.5, 12.5 2.5 C13 3.5, 12.6 6, 12.2 7 Z" fill="#4ce074" />
      <path d="M12.5 7 C14.5 3.2, 17 2.4, 16.6 4.8 C16.2 6.2, 14 6.6, 13 7 Z" fill="#269945" />
      {/* Golden body */}
      <path
        d="M7.5 8.5 C7.5 6.8, 16.5 6.8, 16.5 8.5 C16.5 12.2, 13.8 20.5, 12 22 C10.2 20.5, 7.5 12.2, 7.5 8.5 Z"
        fill="#ffd02b"
        stroke="#b87600"
        strokeWidth="1.2"
      />
      <path d="M9.6 10.5 L12.8 10.5" stroke="#fff7bf" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M11 14 L13.8 14" stroke="#d48800" strokeWidth="1.1" strokeLinecap="round" />
      {/* Sparkle star */}
      <path
        d="M19 5 L19.6 6.8 L21.4 7.4 L19.6 8 L19 9.8 L18.4 8 L16.6 7.4 L18.4 6.8 Z"
        fill="#ffe866"
        stroke="#b87600"
        strokeWidth="0.6"
      />
    </svg>
  );
}

export function BerryIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {/* Green berry leaves */}
      <path
        d="M12 7 C9.5 3.5, 6 4, 6.5 6.8 C7 8.5, 10 8.5, 12 8 Z"
        fill="#2fa851"
        stroke="#1c6e34"
        strokeWidth="0.8"
      />
      <path
        d="M12 7 C14.5 3.5, 18 4, 17.5 6.8 C17 8.5, 14 8.5, 12 8 Z"
        fill="#3dc763"
        stroke="#1c6e34"
        strokeWidth="0.8"
      />
      {/* Plump 3-berry cluster */}
      <circle cx="8.6" cy="14" r="4.3" fill="#e63e79" stroke="#8f1843" strokeWidth="1.1" />
      <circle cx="15.4" cy="14" r="4.3" fill="#d9326d" stroke="#8f1843" strokeWidth="1.1" />
      <circle cx="12" cy="10.8" r="4.5" fill="#f5518a" stroke="#8f1843" strokeWidth="1.1" />
      {/* Glossy highlights */}
      <circle cx="10.6" cy="9.4" r="1.2" fill="#ffc4d9" />
      <circle cx="7.4" cy="12.9" r="1" fill="#ffc4d9" />
      <circle cx="14.2" cy="12.9" r="1" fill="#ffc4d9" />
    </svg>
  );
}

export function MushroomIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {/* Cream stem */}
      <path
        d="M9.5 13 L14.5 13 L15.2 20.2 C15.3 21.1, 14.3 21.6, 12 21.6 C9.7 21.6, 8.7 21.1, 8.8 20.2 Z"
        fill="#f7ebd7"
        stroke="#9c7b56"
        strokeWidth="1.1"
      />
      {/* Warm amber-orange rounded mushroom cap */}
      <path
        d="M3.8 13.4 C3.8 7.5, 7.6 4, 12 4 C16.4 4, 20.2 7.5, 20.2 13.4 C20.2 14.6, 18.8 15, 12 15 C5.2 15, 3.8 14.6, 3.8 13.4 Z"
        fill="#ff8f26"
        stroke="#9c4804"
        strokeWidth="1.2"
      />
      {/* Cute cream spots */}
      <circle cx="8.5" cy="9.5" r="1.5" fill="#fff5df" />
      <circle cx="14.8" cy="8.2" r="1.2" fill="#fff5df" />
      <circle cx="16.2" cy="12" r="1" fill="#fff5df" />
    </svg>
  );
}

export function CloverIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {/* Stem */}
      <path
        d="M12 12 C12 16, 12.6 19.5, 14.2 21.8"
        fill="none"
        stroke="#1b7d3e"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* 4 distinct emerald leaves */}
      <circle cx="8.6" cy="8.4" r="3.6" fill="#2cd165" stroke="#157337" strokeWidth="1" />
      <circle cx="15.4" cy="8.4" r="3.6" fill="#2cd165" stroke="#157337" strokeWidth="1" />
      <circle cx="8.6" cy="14.4" r="3.5" fill="#24b856" stroke="#157337" strokeWidth="1" />
      <circle cx="15.4" cy="14.4" r="3.5" fill="#24b856" stroke="#157337" strokeWidth="1" />
      {/* Golden pearl center */}
      <circle cx="12" cy="11.4" r="1.8" fill="#ffe154" stroke="#9e6d00" strokeWidth="0.8" />
    </svg>
  );
}

export function CollectibleIcon({
  kind,
  className = 'h-4 w-4',
}: {
  kind: CollectibleIconKind;
  className?: string;
}) {
  switch (kind) {
    case 'carrot':
    case 'carrots':
      return <CarrotIcon className={className} />;
    case 'golden_carrot':
    case 'goldenCarrots':
      return <GoldenCarrotIcon className={className} />;
    case 'berry':
    case 'berries':
      return <BerryIcon className={className} />;
    case 'mushroom':
    case 'mushrooms':
      return <MushroomIcon className={className} />;
    case 'clover':
    case 'clovers':
      return <CloverIcon className={className} />;
  }
}

// Tiny bunny head for the Lost Bunnies counter: solid silhouette reads at 12-14px
export function BunnyHeadIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <ellipse cx="8.2" cy="6.6" rx="2.6" ry="5.6" transform="rotate(-12 8.2 6.6)" fill="#ec4880" />
      <ellipse cx="15.8" cy="6.6" rx="2.6" ry="5.6" transform="rotate(12 15.8 6.6)" fill="#ec4880" />
      <ellipse cx="8.4" cy="6.9" rx="1.1" ry="3.6" transform="rotate(-12 8.4 6.9)" fill="#ffc2d6" />
      <ellipse cx="15.6" cy="6.9" rx="1.1" ry="3.6" transform="rotate(12 15.6 6.9)" fill="#ffc2d6" />
      <ellipse cx="12" cy="15.6" rx="7.4" ry="6.6" fill="#ec4880" />
      <circle cx="9.2" cy="14.8" r="1.25" fill="#ffffff" />
      <circle cx="14.8" cy="14.8" r="1.25" fill="#ffffff" />
      <ellipse cx="12" cy="17.6" rx="1.2" ry="0.85" fill="#ffd0de" />
    </svg>
  );
}
