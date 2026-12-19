"use client";

import { useCountUp } from "@/lib/useCountUp";

/** A number that counts to its new value, so totals visibly accumulate. */
export function Count({ value, pad, suffix = "", ms }: { value: number; pad?: number; suffix?: string; ms?: number }) {
  const v = useCountUp(value, ms);
  return (
    <>
      {pad ? String(v).padStart(pad, "0") : v.toLocaleString("en-US")}
      {suffix}
    </>
  );
}
