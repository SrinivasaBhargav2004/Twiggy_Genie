export function TwiggyLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="34"
        height="34"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <rect width="40" height="40" rx="12" fill="#FF6B35" />
        <path
          d="M11 25C11 19.5 15 15.5 20 15.5C25 15.5 29 19.5 29 25H11Z"
          fill="#FFF9F5"
        />
        <rect x="8.5" y="25.5" width="23" height="3" rx="1.5" fill="#FFF9F5" />
        <circle cx="20" cy="13" r="2.2" fill="#FFF9F5" />
        <path
          d="M27.5 9.5L28.4 11.6L30.5 12.5L28.4 13.4L27.5 15.5L26.6 13.4L24.5 12.5L26.6 11.6L27.5 9.5Z"
          fill="#15803D"
        />
      </svg>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-extrabold tracking-tight">
            Twiggy <span className="text-[#FF6B35]">Genie</span>
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            AI Food Assistant
          </span>
        </span>
      )}
    </span>
  );
}
