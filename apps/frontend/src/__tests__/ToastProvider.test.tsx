import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, toast, useToast } from "@/providers/ToastProvider";

function ToastHarness() {
  const t = useToast();
  return (
    <div>
      <button type="button" onClick={() => t.success("Employee created successfully.", "The employee account is ready.")}>
        Trigger Success
      </button>
      <button type="button" onClick={() => t.error("Domain verification failed.", "Please check your DNS configuration and try again.")}>
        Trigger Error
      </button>
      <button type="button" onClick={() => t.warning("Domain verification is pending.")}>
        Trigger Warning
      </button>
      <button type="button" onClick={() => t.info("Synchronization started.")}>
        Trigger Info
      </button>
      <button type="button" onClick={() => t.dismissAll()}>
        Dismiss All
      </button>
    </div>
  );
}

describe("Centralized ToastProvider", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toast.dismissAll();
  });

  afterEach(() => {
    toast.dismissAll();
    vi.useRealTimers();
  });

  it("renders all four notification types at top-center with proper accessibility roles", () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );

    const region = screen.getByLabelText("Notifications");
    expect(region.className).toContain("top-4");
    expect(region.className).toContain("items-center");

    fireEvent.click(screen.getByText("Trigger Success"));
    fireEvent.click(screen.getByText("Trigger Error"));
    fireEvent.click(screen.getByText("Trigger Warning"));
    fireEvent.click(screen.getByText("Trigger Info"));

    expect(screen.getByText("SUCCESS")).toBeInTheDocument();
    expect(screen.getByText("Employee created successfully.")).toBeInTheDocument();
    expect(screen.getByText("The employee account is ready.")).toBeInTheDocument();

    expect(screen.getByText("ERROR")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Domain verification failed.");

    expect(screen.getByText("WARNING")).toBeInTheDocument();
    expect(screen.getByText("INFO")).toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(3);
  });

  it("auto-dismisses after 5 seconds", () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByText("Trigger Success"));
    expect(screen.getByText("Employee created successfully.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4900);
    });
    expect(screen.getByText("Employee created successfully.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(100);
      vi.advanceTimersByTime(250);
    });
    expect(screen.queryByText("Employee created successfully.")).not.toBeInTheDocument();
  });

  it("pauses timer on hover and resumes only the remaining time on mouse leave", () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByText("Trigger Info"));
    const toastEl = screen.getByRole("status");

    // 3000ms elapsed -> 2000ms remaining
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    fireEvent.mouseEnter(toastEl);

    // Even after 10s while hovered, toast stays visible
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByText("Synchronization started.")).toBeInTheDocument();

    // Leave -> should dismiss after remaining 2000ms (not 5000ms)
    fireEvent.mouseLeave(toastEl);
    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(screen.getByText("Synchronization started.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(100);
      vi.advanceTimersByTime(250);
    });
    expect(screen.queryByText("Synchronization started.")).not.toBeInTheDocument();
  });

  it("supports manual close, dismissAll, and duplicate prevention", () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByText("Trigger Error"));
    fireEvent.click(screen.getByText("Trigger Error"));
    expect(screen.getAllByRole("alert")).toHaveLength(1);

    fireEvent.click(screen.getByLabelText("Dismiss notification"));
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Trigger Success"));
    fireEvent.click(screen.getByText("Trigger Warning"));
    expect(screen.getAllByRole("status")).toHaveLength(2);

    fireEvent.click(screen.getByText("Dismiss All"));
    expect(screen.queryAllByRole("status")).toHaveLength(0);
  });

  it("sanitizes SQL/internal error strings and cleans up timers on unmount", () => {
    const { unmount } = render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );

    act(() => {
      toast.error("sqlx::Error relation \"users\" does not exist");
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");

    unmount();
    act(() => {
      vi.advanceTimersByTime(10000);
    });
  });
});
