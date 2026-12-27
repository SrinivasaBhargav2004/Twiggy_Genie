import {
  DEFAULT_CONFIRMATION_TTL_SECONDS,
  DEFAULT_DELIVERY_FEE_PAISE,
  DEFAULT_DELIVERY_SPEED_KMPH,
  DEFAULT_HIGH_VALUE_THRESHOLD_PAISE,
  DEFAULT_TAX_RATE_PERCENT,
} from "@twiggy/shared";

export interface CommerceConfig {
  confirmationTtlSeconds: number;
  highValueThresholdPaise: number;
  deliverySpeedKmph: number;
  deliveryFeePaise: number;
  taxRatePercent: number;
  enforceOpenHours: boolean;
  simulatorEnabled: boolean;
  simulatorAcceptedSeconds: number;
  simulatorPreparingSeconds: number;
  simulatorOutForDeliverySeconds: number;
  simulatorDeliveredSeconds: number;
}

function readNumber(envValue: string | undefined, fallback: number): number {
  if (!envValue) {
    return fallback;
  }
  const parsed = Number(envValue);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function readBoolean(envValue: string | undefined, fallback: boolean): boolean {
  if (envValue === undefined || envValue === "") {
    return fallback;
  }
  return envValue.toLowerCase() === "true" || envValue === "1";
}

export function loadCommerceConfig(): CommerceConfig {
  const highValueInr = readNumber(process.env.HIGH_VALUE_THRESHOLD, DEFAULT_HIGH_VALUE_THRESHOLD_PAISE / 100);
  const deliveryFeeInr = readNumber(process.env.DELIVERY_FEE_FLAT, DEFAULT_DELIVERY_FEE_PAISE / 100);
  return {
    confirmationTtlSeconds: readNumber(
      process.env.CONFIRMATION_TTL_SECONDS,
      DEFAULT_CONFIRMATION_TTL_SECONDS,
    ),
    highValueThresholdPaise: Math.round(highValueInr * 100),
    deliverySpeedKmph: readNumber(process.env.DELIVERY_SPEED_KMPH, DEFAULT_DELIVERY_SPEED_KMPH),
    deliveryFeePaise: Math.round(deliveryFeeInr * 100),
    taxRatePercent: readNumber(process.env.TAX_RATE_PERCENT, DEFAULT_TAX_RATE_PERCENT),
    enforceOpenHours: readBoolean(process.env.ENFORCE_OPEN_HOURS, true),
    simulatorEnabled: readBoolean(process.env.ORDER_SIMULATOR_ENABLED, true),
    simulatorAcceptedSeconds: readNumber(process.env.SIMULATOR_ACCEPTED_SECONDS, 15),
    simulatorPreparingSeconds: readNumber(process.env.SIMULATOR_PREPARING_SECONDS, 30),
    simulatorOutForDeliverySeconds: readNumber(process.env.SIMULATOR_OUT_FOR_DELIVERY_SECONDS, 60),
    simulatorDeliveredSeconds: readNumber(process.env.SIMULATOR_DELIVERED_SECONDS, 120),
  };
}
