import DOMPurify from "dompurify";

const SAFE_EMAIL_TAGS = [
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "code",
  "div",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
];

const SAFE_EMAIL_ATTRS = [
  "alt",
  "border",
  "cellpadding",
  "cellspacing",
  "class",
  "colspan",
  "dir",
  "height",
  "href",
  "rel",
  "rowspan",
  "src",
  "target",
  "title",
  "width",
];

/**
 * Sanitizes untrusted HTML email bodies using DOMPurify.
 * Removes scripts, event handlers, embedded objects/iframes, forms, and javascript:/vbscript:/data: URIs
 * while preserving normal email formatting.
 */
export function sanitizeEmailHtml(rawHtml: string): string {
  if (!rawHtml) return "";

  const sanitized = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: SAFE_EMAIL_TAGS,
    ALLOWED_ATTR: SAFE_EMAIL_ATTRS,
    FORBID_TAGS: [
      "script",
      "style",
      "iframe",
      "frame",
      "frameset",
      "object",
      "embed",
      "applet",
      "form",
      "input",
      "button",
      "textarea",
      "select",
      "meta",
      "link",
      "base",
      "svg",
      "math",
    ],
    FORBID_ATTR: [
      "style",
      "onerror",
      "onload",
      "onclick",
      "onmouseover",
      "onfocus",
      "onblur",
      "srcdoc",
      "formaction",
    ],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i,
  });

  if (typeof DOMParser === "undefined") {
    return sanitized;
  }

  const doc = new DOMParser().parseFromString(sanitized, "text/html");
  doc.querySelectorAll("a[href]").forEach((anchor) => {
    const href = (anchor.getAttribute("href") ?? "").trim().toLowerCase();
    if (
      href.startsWith("javascript:") ||
      href.startsWith("vbscript:") ||
      href.startsWith("data:")
    ) {
      anchor.removeAttribute("href");
    } else {
      anchor.setAttribute("target", "_blank");
      anchor.setAttribute("rel", "noopener noreferrer");
    }
  });
  doc.querySelectorAll("img[src]").forEach((img) => {
    const src = (img.getAttribute("src") ?? "").trim().toLowerCase();
    if (!src.startsWith("https://") && !src.startsWith("http://")) {
      img.removeAttribute("src");
    }
  });

  return doc.body.innerHTML;
}

/**
 * Wraps sanitized email HTML in a self-contained document for rendering inside a sandboxed iframe.
 */
export function buildSandboxedEmailDocument(rawHtml: string): string {
  const safeBody = sanitizeEmailHtml(rawHtml);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http:; style-src 'unsafe-inline';" />
<style>
  body {
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    color: #0f172a;
    word-break: break-word;
  }
  a { color: #2563eb; }
  img { max-width: 100%; height: auto; }
  blockquote { margin: 8px 0; padding-left: 12px; border-left: 3px solid #cbd5e1; color: #475569; }
  pre, code { background: #f1f5f9; border-radius: 4px; padding: 2px 4px; }
  table { border-collapse: collapse; max-width: 100%; }
</style>
</head>
<body>${safeBody}</body>
</html>`;
}
