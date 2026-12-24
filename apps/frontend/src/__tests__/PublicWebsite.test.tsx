import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { PublicHeader } from "@/components/layout/PublicHeader";
import PublicHomePage from "@/app/page";
import HelpCenterPage from "@/app/help/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

describe("PublicHeader & Privacy Rules", () => {
  it("renders exactly one Login link and never exposes Super Admin", () => {
    render(
      <ThemeProvider>
        <PublicHeader />
      </ThemeProvider>,
    );
    const loginLinks = screen.getAllByRole("link", { name: "Login" });
    expect(loginLinks).toHaveLength(1);
    expect(screen.queryByText(/Super Admin/i)).not.toBeInTheDocument();
  });
});

describe("ThemeToggle", () => {
  it("switches to dark mode and persists preference", () => {
    render(
      <ThemeProvider>
        <PublicHeader />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Dark theme" })[0]);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("simca-theme")).toBe("dark");

    fireEvent.click(screen.getAllByRole("button", { name: "Light theme" })[0]);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("simca-theme")).toBe("light");
  });
});

describe("PublicHomePage", () => {
  it("renders Hero, Problem/Solution cards, and interactive FAQ accordion", () => {
    render(
      <ThemeProvider>
        <PublicHomePage />
      </ThemeProvider>,
    );
    expect(
      screen.getByText("Business email that works the way your team does."),
    ).toBeInTheDocument();
    expect(screen.getByText("Get started with SIMCA MAIL")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /CREATE MY ACCOUNT/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Three email headaches. Now sorted.")).toBeInTheDocument();
    expect(screen.getByText("Plans that grow with your team.")).toBeInTheDocument();

    const faqBtn = screen.getByRole("button", { name: /How does domain verification work/i });
    fireEvent.click(faqBtn);
    expect(faqBtn).toHaveAttribute("aria-expanded", "true");
  });
});

describe("HelpCenterPage", () => {
  it("filters help articles by search query", () => {
    render(
      <ThemeProvider>
        <HelpCenterPage />
      </ThemeProvider>,
    );
    const search = screen.getByLabelText("Search Help Center articles");
    fireEvent.change(search, { target: { value: "DKIM" } });
    expect(
      screen.getByText("Configuring MX, SPF, DKIM, and DMARC records"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("How to register your organization on Simca Mail"),
    ).not.toBeInTheDocument();
  });
});
