import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { getPageList, WindowedPagination } from "./WindowedPagination";

afterEach(cleanup);

describe("WindowedPagination", () => {
  it("computes compact page windows with ellipses", () => {
    expect(getPageList(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(getPageList(5, 10)).toEqual([1, "…", 4, 5, 6, "…", 10]);
  });

  it("renders nothing when total pages <= 1", () => {
    const { container } = render(
      <WindowedPagination page={1} pages={1} onChange={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("invokes onChange when selecting page numbers or Next", () => {
    const onChange = vi.fn();
    render(<WindowedPagination page={2} pages={5} onChange={onChange} />);

    fireEvent.click(screen.getByText("4"));
    expect(onChange).toHaveBeenCalledWith(4);

    fireEvent.click(screen.getByText("Next"));
    expect(onChange).toHaveBeenCalledWith(3);
  });
});
