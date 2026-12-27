export function getCurrentIstMinutes(referenceDate: Date = new Date()): number {
  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(referenceDate);
  const hourPart = parts.find((part) => part.type === "hour")?.value ?? "0";
  const minutePart = parts.find((part) => part.type === "minute")?.value ?? "0";
  const hours = Number.parseInt(hourPart, 10) % 24;
  const minutes = Number.parseInt(minutePart, 10);
  return hours * 60 + minutes;
}

function parseTimeToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

export function isWithinOpenHours(openHours: string, referenceDate: Date = new Date()): boolean {
  const segments = openHours.split("-");
  if (segments.length !== 2) {
    return false;
  }
  const startMinutes = parseTimeToMinutes(segments[0]);
  const endMinutes = parseTimeToMinutes(segments[1]);
  if (startMinutes === null || endMinutes === null) {
    return false;
  }
  const currentMinutes = getCurrentIstMinutes(referenceDate);
  if (startMinutes === endMinutes) {
    return true;
  }
  if (startMinutes < endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }
  return currentMinutes >= startMinutes || currentMinutes < endMinutes;
}

export function checkRestaurantAvailability(
  isOpenFlag: boolean,
  openHours: string,
  options?: { enforceHours?: boolean; referenceDate?: Date },
): { open: boolean; reason?: string } {
  if (!isOpenFlag) {
    return {
      open: false,
      reason: "Restaurant is currently marked closed and cannot accept orders.",
    };
  }
  const enforceHours = options?.enforceHours ?? true;
  if (enforceHours && !isWithinOpenHours(openHours, options?.referenceDate)) {
    return {
      open: false,
      reason: `Restaurant is outside operating hours (${openHours} IST).`,
    };
  }
  return { open: true };
}
