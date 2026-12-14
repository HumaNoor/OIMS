import { describe, expect, it } from "vitest";
import { calculateOrderAmounts, fromCents, toCents } from "../netlify/functions/utils/money.js";
import { toCsv } from "../netlify/functions/utils/csv.js";
import { hashPassword, verifyPassword } from "../netlify/functions/utils/crypto.js";

describe("Financial & Security Utilities", () => {
  it("computes exact integer-cents order totals without floating-point drift", () => {
    const line1 = toCents("19.99") * 3; // 5997
    const line2 = toCents("0.10") * 2; // 20
    const amounts = calculateOrderAmounts({
      lineTotalsCents: [line1, line2],
      discountAmount: 5.0,
      taxRate: 0.0825,
    });

    expect(fromCents(amounts.subtotalCents)).toBe("60.17");
    expect(fromCents(amounts.discountCents)).toBe("5.00");
    expect(fromCents(amounts.taxCents)).toBe("4.55");
    expect(fromCents(amounts.totalCents)).toBe("59.72");
  });

  it("rejects negative discount or discount exceeding subtotal", () => {
    expect(() =>
      calculateOrderAmounts({
        lineTotalsCents: [1000],
        discountAmount: 15,
        taxRate: 0.08,
      })
    ).toThrow();
  });

  it("neutralizes CSV formula injection and escapes quotes properly", () => {
    const csv = toCsv(
      [
        { key: "name", label: "Name" },
        { key: "notes", label: "Notes" },
      ],
      [
        { name: "=CMD|' /C calc'!A0", notes: 'Line "quoted", comma' },
        { name: "+SUM(A1:A2)", notes: "Normal" },
      ]
    );

    const lines = csv.split("\r\n");
    expect(lines[1]).toBe(`'=CMD|' /C calc'!A0,"Line ""quoted"", comma"`);
    expect(lines[2]).toBe("'+SUM(A1:A2),Normal");
  });

  it("hashes and verifies passwords with per-password random salts", async () => {
    const hash1 = await hashPassword("SecurePass123!");
    const hash2 = await hashPassword("SecurePass123!");
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword("SecurePass123!", hash1)).toBe(true);
    expect(await verifyPassword("WrongPassword!", hash1)).toBe(false);
  });
});
