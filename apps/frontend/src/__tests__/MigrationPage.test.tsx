import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { ThemeProvider } from "@/providers/ThemeProvider";
import PublicMigrationPage from "@/app/migration/page";

describe("PublicMigrationPage", () => {
  it("renders the 3-step migration process", () => {
    render(
      <ThemeProvider>
        <PublicMigrationPage />
      </ThemeProvider>,
    );
    expect(
      screen.getByText("Switch to better business email, without losing what matters."),
    ).toBeInTheDocument();
    expect(screen.getByText("Choose your plan")).toBeInTheDocument();
    expect(screen.getByText("Connect your domain")).toBeInTheDocument();
    expect(screen.getByText("Migrate your data")).toBeInTheDocument();
  });
});
