import { useState } from "react";
import { Utensils } from "lucide-react";
import { getFoodImage } from "../lib/food-images";

export function FoodImage({
  lookupKey,
  alt,
  className = "",
}: {
  lookupKey: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#FF6B35]/20 to-[#15803D]/15 text-[#FF6B35] ${className}`}
      >
        <Utensils className="h-7 w-7 opacity-80" />
      </div>
    );
  }

  return (
    <img
      src={getFoodImage(lookupKey)}
      alt={alt}
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
