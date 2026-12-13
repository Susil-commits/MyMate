import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import StatusBadge from "./StatusBadge";

afterEach(cleanup);

describe("StatusBadge", () => {
  it("renders status label cleanly for booking, payment, kyc, and SOS states", () => {
    render(
      <div>
        <StatusBadge status="ongoing" kind="booking" />
        <StatusBadge status="paid" kind="payment" />
        <StatusBadge status="approved" kind="kyc" />
        <StatusBadge status="triggered" />
      </div>
    );

    expect(screen.getByText("ongoing").className).toContain("emerald");
    expect(screen.getByText("paid").className).toContain("emerald");
    expect(screen.getByText("approved").className).toContain("emerald");
    expect(screen.getByText("triggered").className).toContain("red");
  });

  it("falls back to unknown when status is empty", () => {
    render(<StatusBadge status="" />);
    expect(screen.getByText("unknown")).toBeTruthy();
  });
});
