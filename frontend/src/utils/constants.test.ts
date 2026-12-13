import { describe, it, expect } from "vitest";
import {
  formatINR,
  resolveAssetUrl,
  newIdempotencyKey,
  escapeCSVCell,
  API_ORIGIN,
} from "./constants";

describe("constants helpers", () => {
  it("formats Indian Rupee amounts cleanly", () => {
    expect(formatINR(1500)).toBe("₹1,500");
    expect(formatINR(100000)).toBe("₹1,00,000");
    expect(formatINR(0)).toBe("₹0");
  });

  it("resolves absolute, blob, and relative asset URLs", () => {
    expect(resolveAssetUrl("")).toBe("");
    expect(resolveAssetUrl("https://cdn.example.com/a.jpg")).toBe("https://cdn.example.com/a.jpg");
    expect(resolveAssetUrl({ url: "blob:http://localhost/123" })).toBe("blob:http://localhost/123");
    expect(resolveAssetUrl("/uploads/doc.png")).toBe(`${API_ORIGIN}/uploads/doc.png`);
    expect(resolveAssetUrl("uploads/doc.png")).toBe(`${API_ORIGIN}/uploads/doc.png`);
  });

  it("generates distinct non-empty idempotency keys", () => {
    const a = newIdempotencyKey();
    const b = newIdempotencyKey();
    expect(a.length).toBeGreaterThan(8);
    expect(a).not.toBe(b);
  });

  it("neutralizes spreadsheet formula prefixes in CSV cells", () => {
    expect(escapeCSVCell("Regular Ride")).toBe('"Regular Ride"');
    expect(escapeCSVCell("=SUM(A1:A2)")).toBe("\"'=SUM(A1:A2)\"");
    expect(escapeCSVCell("+cmd|calc")).toBe("\"'+cmd|calc\"");
    expect(escapeCSVCell('Say "Hi"')).toBe('"Say ""Hi"""');
  });
});
