import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiRequest } from "../lib/api/client";

describe("apiRequest client behavior", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("coalesces concurrent 401 responses into a single /auth/refresh call and retries", async () => {
    let refreshCount = 0;
    let firstCallAttempts = 0;
    let secondCallAttempts = 0;

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) {
        refreshCount += 1;
        // Slight delay so both concurrent 401s await the same in-flight refresh
        await new Promise((r) => setTimeout(r, 15));
        return new Response(JSON.stringify({ status: "refreshed" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.endsWith("/auth/me")) {
        firstCallAttempts += 1;
        if (firstCallAttempts === 1) {
          return new Response(
            JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ user: { id: "u1" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.endsWith("/org/domains")) {
        secondCallAttempts += 1;
        if (secondCallAttempts === 1) {
          return new Response(
            JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify([{ id: "d1" }]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const [me, domains] = await Promise.all([
      apiRequest<{ user: { id: string } }>("/auth/me"),
      apiRequest<Array<{ id: string }>>("/org/domains"),
    ]);

    expect(me.user.id).toBe("u1");
    expect(domains).toEqual([{ id: "d1" }]);
    expect(refreshCount).toBe(1);
    expect(firstCallAttempts).toBe(2);
    expect(secondCallAttempts).toBe(2);
  });

  it("surfaces ApiClientError on 500 without triggering refresh or redirect", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: {
            code: "INTERNAL_ERROR",
            message: "Database connection failed",
            request_id: "req-500",
          },
        }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(apiRequest("/public/plans")).rejects.toMatchObject({
      name: "ApiClientError",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Database connection failed",
      requestId: "req-500",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws 408 REQUEST_TIMEOUT when the request exceeds timeoutMs", async () => {
    global.fetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          });
        }),
    ) as typeof fetch;

    await expect(
      apiRequest("/public/plans", {}, undefined, 25),
    ).rejects.toBeInstanceOf(ApiClientError);

    await expect(
      apiRequest("/public/plans", {}, undefined, 25),
    ).rejects.toMatchObject({
      status: 408,
      code: "REQUEST_TIMEOUT",
    });
  });
});
