import { DEFAULT_DELIVERY_SPEED_KMPH } from "./constants.js";

const EARTH_RADIUS_KM = 6371;

function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function calculateDistanceKm(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const dLat = degreesToRadians(toLat - fromLat);
  const dLng = degreesToRadians(toLng - fromLng);
  const lat1 = degreesToRadians(fromLat);
  const lat2 = degreesToRadians(toLat);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export function calculateTravelMinutes(
  distanceKm: number,
  averageSpeedKmph = DEFAULT_DELIVERY_SPEED_KMPH,
): number {
  const safeSpeed = averageSpeedKmph > 0 ? averageSpeedKmph : DEFAULT_DELIVERY_SPEED_KMPH;
  return (distanceKm / safeSpeed) * 60;
}

export function calculateDeliveryEtaMinutes(
  prepMinutes: number,
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  averageSpeedKmph = DEFAULT_DELIVERY_SPEED_KMPH,
): { distanceKm: number; travelMinutes: number; etaMinutes: number } {
  const distanceKm = calculateDistanceKm(fromLat, fromLng, toLat, toLng);
  const travelMinutes = calculateTravelMinutes(distanceKm, averageSpeedKmph);
  const etaMinutes = Math.max(1, Math.ceil(prepMinutes + travelMinutes));
  return {
    distanceKm,
    travelMinutes: Math.ceil(travelMinutes),
    etaMinutes,
  };
}
