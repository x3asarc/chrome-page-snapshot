# Chrome Page Snapshot

A Manifest V3 Chrome extension that captures a compact visual/layout snapshot of any webpage and copies it to the clipboard — ready to paste into an LLM prompt.

## What it does

Click **"Copy Visual Snapshot"** in the popup and it will:

1. Traverse `document.body` up to **depth 3**, collecting only **visible** elements
2. For each element, record:
   - `tag`, `id`, `classList`, `role`, short `text` (≤ 80 chars)
   - **Layout hints**: `display`, `position`, `flexDirection`, `justifyContent`, `alignItems`, `gridTemplateColumns`, `width`, `height`
   - **Style tokens**: `color`, `backgroundColor`, `fontFamily`, `fontSize`, `fontWeight`, `borderRadius`, `boxShadow`, `padding`, `margin`, `gap`
3. Capture a **JPEG viewport screenshot** (60% quality) as `screenshot_base64`
4. Size-guard to **≤ 10KB** — children pruned if over
5. Copy the final JSON to your clipboard

## Output format

```json
{
  "url": "https://example.com",
  "title": "Page Title",
  "viewport": { "width": 1280, "height": 800 },
  "snapshot": [
    {
      "path": "body > main > div.card",
      "tag": "div",
      "role": "card",
      "text": "shortened inner text…",
      "layout": { "display": "flex", "flexDirection": "column" },
      "style": { "backgroundColor": "rgb(255,255,255)", "borderRadius": "8px" },
      "children": [...]
    }
  ],
  "screenshot_base64": "..."
}
```

## Install

1. Download or clone this repo
2. Go to `chrome://extensions/`
3. Enable **Developer mode** (top-right toggle)
4. Click **"Load unpacked"** → select this folder

## Permissions

- `activeTab` — access the current tab only when the popup button is clicked
- `scripting` — inject the snapshot function into the page
- `tabs` — capture a screenshot of the visible viewport

No network requests. No storage. No background activity beyond the screenshot capture.
