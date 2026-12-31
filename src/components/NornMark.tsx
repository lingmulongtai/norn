interface NornMarkProps {
  className?: string;
}

export function NornMark({ className = 'h-[18px] w-[28px]' }: NornMarkProps) {
  return (
    <svg
      viewBox="0 0 24 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M7 1.5C3.962 1.5 1.5 3.962 1.5 7V9C1.5 12.038 3.962 14.5 7 14.5C9.1 14.5 10.6 13.1 12 13.1C13.4 13.1 14.9 14.5 17 14.5C20.038 14.5 22.5 12.038 22.5 9V7C22.5 3.962 20.038 1.5 17 1.5C14.9 1.5 13.4 2.9 12 2.9C10.6 2.9 9.1 1.5 7 1.5Z"
        fill="currentColor"
      />
    </svg>
  );
}
