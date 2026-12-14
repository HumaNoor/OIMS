export function toCents(amount: string | number): number {
  const num = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary value: ${amount}`);
  }
  return Math.round(num * 100);
}

export function fromCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function calculateOrderAmounts(params: {
  lineTotalsCents: number[];
  discountAmount: number;
  taxRate: number;
}): {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
} {
  const subtotalCents = params.lineTotalsCents.reduce((sum, v) => sum + v, 0);
  const discountCents = toCents(params.discountAmount);

  if (discountCents < 0 || discountCents > subtotalCents) {
    throw new Error("Discount cannot be negative or exceed order subtotal");
  }

  const taxableCents = subtotalCents - discountCents;
  const taxCents = Math.round(taxableCents * params.taxRate);
  const totalCents = taxableCents + taxCents;

  return {
    subtotalCents,
    discountCents,
    taxCents,
    totalCents,
  };
}
