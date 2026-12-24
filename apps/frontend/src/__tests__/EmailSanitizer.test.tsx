import { describe, expect, it } from "vitest";
import { buildSandboxedEmailDocument, sanitizeEmailHtml } from "@/lib/sanitize-email-html";

describe("sanitizeEmailHtml & buildSandboxedEmailDocument", () => {
  it("strips <script> tags and inline event handlers", () => {
    const dirty =
      '<p>Hello</p><script>alert("xss")</script><img src="https://example.com/a.png" onerror="fetch(\'https://evil.test\')" /><div onclick="alert(2)">Click</div>';
    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("alert(");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("onclick");
    expect(clean).toContain("<p>Hello</p>");
    expect(clean).toContain("https://example.com/a.png");
  });

  it("removes javascript:, vbscript:, and data: URLs while preserving safe links", () => {
    const dirty = [
      '<a href="javascript:alert(1)">Bad JS</a>',
      '<a href="vbscript:msgbox(1)">Bad VBS</a>',
      '<a href="data:text/html,<script>alert(1)</script>">Bad Data</a>',
      '<a href="https://simcamail.com/docs">Docs</a>',
    ].join(" ");
    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("vbscript:");
    expect(clean).not.toContain("data:text/html");
    expect(clean).toContain('href="https://simcamail.com/docs"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('target="_blank"');
  });

  it("strips unsafe embedded tags like iframe, object, embed, and form", () => {
    const dirty =
      '<iframe src="https://evil.test"></iframe><object data="x"></object><form action="https://evil.test"><input type="text" /></form><strong>Safe</strong>';
    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("<object");
    expect(clean).not.toContain("<form");
    expect(clean).not.toContain("<input");
    expect(clean).toContain("<strong>Safe</strong>");
  });

  it("builds a CSP-protected sandboxed HTML document", () => {
    const doc = buildSandboxedEmailDocument("<p>Quarterly <strong>Update</strong></p><script>evil()</script>");
    expect(doc).toContain("Content-Security-Policy");
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain("<p>Quarterly <strong>Update</strong></p>");
    expect(doc).not.toContain("evil()");
  });
});
