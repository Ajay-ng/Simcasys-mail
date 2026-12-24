import { act, render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/StateViews";

describe("StateViews", () => {
  it("renders LoadingState with accessible status role", () => {
    render(<LoadingState label="Loading mailboxes..." />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading mailboxes...");
  });

  it("renders EmptyState with title and description", () => {
    render(<EmptyState title="No emails" description="Your inbox is empty." />);
    expect(screen.getByText("No emails")).toBeInTheDocument();
    expect(screen.getByText("Your inbox is empty.")).toBeInTheDocument();
  });

  it("renders ErrorBanner and invokes retry callback", () => {
    const onRetry = vi.fn();
    render(<ErrorBanner message="Network error" onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Network error");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("auto-dismisses ErrorBanner after 5s + 300ms fade and formats technical messages", () => {
    vi.useFakeTimers();
    render(<ErrorBanner message="Failed to fetch" />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Cannot connect to the server. Please check your connection and try again.",
    );

    act(() => {
      vi.advanceTimersByTime(5300);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
