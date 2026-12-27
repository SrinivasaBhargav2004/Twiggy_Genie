import { Flame, Leaf } from "lucide-react";

export function DietBadge({
  vegType,
  jainFriendly = false,
}: {
  vegType: string;
  jainFriendly?: boolean;
}) {
  if (jainFriendly && vegType === "veg") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#15803D]/12 px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
        <Leaf className="h-3 w-3" />
        Jain
      </span>
    );
  }
  if (vegType === "veg") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#15803D]/12 px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
        <span className="h-2 w-2 rounded-full bg-[#15803D]" />
        Veg
      </span>
    );
  }
  if (vegType === "egg") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        Egg
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-500/12 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-400">
      <span className="h-2 w-2 rounded-full bg-red-600" />
      Non-Veg
    </span>
  );
}

export function SpiceIndicator({ level }: { level: number }) {
  if (level <= 0) {
    return <span className="text-[11px] text-muted">Mild</span>;
  }
  const activeCount = Math.min(3, Math.ceil(level / 2));
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#FF6B35]" title={`Spice level ${level}/5`}>
      {Array.from({ length: activeCount }).map((_, idx) => (
        <Flame key={idx} className="h-3 w-3 fill-current" />
      ))}
      <span className="ml-0.5">{level}/5</span>
    </span>
  );
}
