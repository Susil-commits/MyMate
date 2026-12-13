import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ConfirmDialog from "./ConfirmDialog";

afterEach(cleanup);

describe("ConfirmDialog", () => {
  it("does not render when closed", () => {
    const { container } = render(
      <ConfirmDialog
        open={false}
        title="Delete Driver"
        message="Are you sure?"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders dialog and fires confirm and cancel callbacks", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        open={true}
        title="Cancel Trip"
        message="Refund will be processed to wallet."
        confirmLabel="Yes, Cancel"
        cancelLabel="Keep Trip"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Cancel Trip")).toBeTruthy();

    fireEvent.click(screen.getByText("Keep Trip"));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Yes, Cancel"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
