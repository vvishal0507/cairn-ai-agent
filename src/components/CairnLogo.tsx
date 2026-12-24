interface CairnLogoProps {
  size?: number;
  className?: string;
}

/**
 * Minimal stacked river-stone emblem representing a trail cairn —
 * guidance before impact, grounded recovery after.
 */
export function CairnLogo({ size = 28, className = '' }: CairnLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Base stone */}
      <rect
        x="4"
        y="21.5"
        width="24"
        height="6.5"
        rx="3.25"
        className="fill-[#111827] dark:fill-[#F3F4F6]"
      />
      {/* Middle stone */}
      <rect
        x="8"
        y="13"
        width="16"
        height="6.2"
        rx="3.1"
        className="fill-[#374151] dark:fill-[#9CA3AF]"
      />
      {/* Capstone — warm amber signal */}
      <rect x="11.5" y="4.5" width="9" height="6.2" rx="3.1" fill="#D97706" />
    </svg>
  );
}
