import { t } from "./index.js";

/**
 * How much of a medicine to take, as every list of medicines shows it: what the person
 * wrote, or else the number, unit and route that came from another system. The doctor
 * packet prints the same. Null if none is known.
 */
export function doseOf(medicine: {
  doseText: string | null;
  doseValue: number | null;
  doseUnit: string | null;
  route: string | null;
}): string | null {
  const { doseText, doseValue, doseUnit, route } = medicine;
  if (doseText?.trim()) return doseText.trim();
  const parts = [doseValue === null ? null : amount(doseValue, doseUnit), route?.trim()];
  return parts.filter(Boolean).join(" · ") || null;
}

function amount(number: number, unit: string | null): string {
  // All digits, and never "1e-7".
  const format = { useGrouping: false, maximumSignificantDigits: 15 };
  const value = new Intl.NumberFormat("en-US", format).format(number);
  // A dose without its unit must not look complete.
  return unit?.trim() ? `${value} ${unit.trim()}` : t("en", "packet.doseWithoutUnit", { value });
}
