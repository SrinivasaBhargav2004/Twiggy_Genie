import { DEFAULT_DELIVERY_FEE_PAISE, DEFAULT_TAX_RATE_PERCENT } from "./constants.js";

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function formatInr(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees % 1 === 0 ? rupees.toFixed(0) : rupees.toFixed(2)}`;
}

export interface CartFinancialTotals {
  subtotalPaise: number;
  deliveryFeePaise: number;
  taxPaise: number;
  totalPaise: number;
}

export function calculateFinancialTotals(
  subtotalPaise: number,
  deliveryFeePaise = DEFAULT_DELIVERY_FEE_PAISE,
  taxRatePercent = DEFAULT_TAX_RATE_PERCENT,
): CartFinancialTotals {
  if (subtotalPaise <= 0) {
    return {
      subtotalPaise: 0,
      deliveryFeePaise: 0,
      taxPaise: 0,
      totalPaise: 0,
    };
  }
  const safeSubtotal = Math.round(subtotalPaise);
  const safeDeliveryFee = Math.round(deliveryFeePaise);
  const taxPaise = Math.round((safeSubtotal * taxRatePercent) / 100);
  const totalPaise = safeSubtotal + safeDeliveryFee + taxPaise;
  return {
    subtotalPaise: safeSubtotal,
    deliveryFeePaise: safeDeliveryFee,
    taxPaise,
    totalPaise,
  };
}
