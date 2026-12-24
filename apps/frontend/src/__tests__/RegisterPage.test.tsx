import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RegisterPage from "../app/(auth)/register/page";
import { ApiClientError, authApi } from "../lib/api/client";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

describe("RegisterPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
  });

  it("renders marketing headline, Business/Personal radio options, and exact inputs", () => {
    render(<RegisterPage />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(/Easy, reliable/i);
    expect(heading).toHaveTextContent(/business email/i);
    expect(screen.getByText(/Get started with SIMCA MAIL/i)).toBeInTheDocument();

    expect(screen.getByRole("radio", { name: /Business Email/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Personal Email/i })).not.toBeChecked();

    expect(screen.getByPlaceholderText("Name *")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email *")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Password *")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Phone Number *")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Sign In/i })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getByRole("link", { name: /Terms of Service/i })).toHaveAttribute(
      "href",
      "/legal/terms",
    );
    expect(screen.getByRole("link", { name: /Privacy Policy/i })).toHaveAttribute(
      "href",
      "/legal/privacy",
    );
    expect(screen.getByRole("button", { name: /CREATE MY ACCOUNT/i })).toBeDisabled();
  });

  it("switches to Personal Email inputs when Personal Email radio is selected", () => {
    render(<RegisterPage />);

    fireEvent.click(screen.getByRole("radio", { name: /Personal Email/i }));
    expect(screen.getByRole("radio", { name: /Personal Email/i })).toBeChecked();

    expect(screen.getByPlaceholderText("Username *")).toBeInTheDocument();
    expect(screen.getByText("@simcamail.com")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Password *")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("First Name *")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Last Name *")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Phone Number *")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Name *")).not.toBeInTheDocument();
  });

  it("toggles password visibility and validates email/phone inputs", async () => {
    render(<RegisterPage />);

    const passwordInput = screen.getByPlaceholderText("Password *") as HTMLInputElement;
    expect(passwordInput.type).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: /Show password/i }));
    expect(passwordInput.type).toBe("text");

    const emailInput = screen.getByPlaceholderText("Email *");
    fireEvent.change(emailInput, { target: { value: "invalid-email" } });
    fireEvent.blur(emailInput);
    expect(
      await screen.findByText(/Please enter a valid email address/i),
    ).toBeInTheDocument();

    const phoneInput = screen.getByPlaceholderText("Phone Number *");
    fireEvent.change(phoneInput, { target: { value: "123" } });
    fireEvent.blur(phoneInput);
    expect(
      await screen.findByText(/Please enter a valid phone number/i),
    ).toBeInTheDocument();
  });

  it("submits Business Email registration to authApi and redirects to /organization-admin", async () => {
    const registerSpy = vi
      .spyOn(authApi, "registerOrganization")
      .mockResolvedValueOnce({
        organization: { id: "org-1", name: "Acme", slug: "acme-1234" },
        csrf_token: "csrf-1",
      });

    render(<RegisterPage />);

    fireEvent.change(screen.getByPlaceholderText("Name *"), {
      target: { value: "Alex Morgan" },
    });
    fireEvent.change(screen.getByPlaceholderText("Email *"), {
      target: { value: "alex@acme.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password *"), {
      target: { value: "StrongPassword!123" },
    });
    fireEvent.change(screen.getByPlaceholderText("Phone Number *"), {
      target: { value: "+15551234567" },
    });
    fireEvent.click(screen.getByRole("checkbox"));

    const submitBtn = screen.getByRole("button", { name: /CREATE MY ACCOUNT/i });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(registerSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: "Alex Morgan",
          email: "alex@acme.com",
          password: "StrongPassword!123",
          phone_number: "+15551234567",
          organization_name: "Acme",
        }),
      );
      expect(pushMock).toHaveBeenCalledWith("/organization-admin");
    });
  });

  it("displays backend duplicate email error in ErrorBanner", async () => {
    vi.spyOn(authApi, "registerOrganization").mockRejectedValueOnce(
      new ApiClientError(
        409,
        "CONFLICT",
        "An account with this email address already exists.",
      ),
    );

    render(<RegisterPage />);

    fireEvent.change(screen.getByPlaceholderText("Name *"), {
      target: { value: "Alex Morgan" },
    });
    fireEvent.change(screen.getByPlaceholderText("Email *"), {
      target: { value: "alex@acme.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password *"), {
      target: { value: "StrongPassword!123" },
    });
    fireEvent.change(screen.getByPlaceholderText("Phone Number *"), {
      target: { value: "+15551234567" },
    });
    fireEvent.click(screen.getByRole("checkbox"));

    fireEvent.click(screen.getByRole("button", { name: /CREATE MY ACCOUNT/i }));

    expect(
      await screen.findByText(/An account with this email address already exists/i),
    ).toBeInTheDocument();
  });
});
