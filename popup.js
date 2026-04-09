(() => {
  const btn = document.getElementById('btn');
  const status = document.getElementById('status');

  function setStatus(msg, cls = '') {
    status.textContent = msg;
    status.className = cls;
  }

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    setStatus('Capturing snapshot…');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('No active tab found.');

      // Inject & run the content script
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: captureSnapshot,
        args: [tab.url, tab.title]
      });

      if (result.error) throw new Error(result.error);

      const snapshotData = result.result;

      // Try to capture screenshot via background
      let screenshotB64 = null;
      try {
        screenshotB64 = await chrome.runtime.sendMessage({ type: 'CAPTURE_SCREENSHOT', tabId: tab.id });
      } catch (_) { /* optional – ignore if it fails */ }

      if (screenshotB64) snapshotData.screenshot_base64 = screenshotB64;

      // Serialize & size-guard
      let output = JSON.stringify(snapshotData, null, 2);
      const MAX_BYTES = 10_000;
      if (output.length > MAX_BYTES) {
        // Re-serialize without screenshot and trim snapshot array
        delete snapshotData.screenshot_base64;
        trimSnapshot(snapshotData.snapshot, MAX_BYTES);
        output = JSON.stringify(snapshotData, null, 2);
        // If still over, hard-truncate
        if (output.length > MAX_BYTES) output = output.slice(0, MAX_BYTES) + '\n// [truncated]';
      }

      await navigator.clipboard.writeText(output);
      setStatus('✓ Copied to clipboard!', 'ok');
    } catch (e) {
      setStatus('Error: ' + (e.message || e), 'err');
    } finally {
      btn.disabled = false;
    }
  });

  // Trim snapshot children to reduce size
  function trimSnapshot(nodes, budget) {
    if (!nodes) return;
    let str = JSON.stringify(nodes);
    if (str.length <= budget) return;
    // Progressively remove last children until under budget
    function pruneChildren(arr, depth = 0) {
      for (const node of arr) {
        if (node.children && node.children.length > 0) {
          if (depth >= 2) { node.children = []; }
          else pruneChildren(node.children, depth + 1);
        }
      }
    }
    pruneChildren(nodes);
  }

  // ─── Content Script Function ───────────────────────────────────────────────
  // This runs inside the page context via executeScript
  function captureSnapshot(pageUrl, pageTitle) {
    const MAX_DEPTH = 3;
    const MAX_TEXT = 80;
    const MAX_CHILDREN = 12; // per node to keep output sane

    const LAYOUT_PROPS = [
      'display', 'position', 'flexDirection', 'justifyContent', 'alignItems',
      'gridTemplateColumns', 'width', 'height'
    ];
    const STYLE_PROPS = [
      'color', 'backgroundColor', 'fontFamily', 'fontSize', 'fontWeight',
      'borderRadius', 'boxShadow', 'padding', 'margin', 'gap'
    ];

    function isVisible(el) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none') return false;
      if (cs.visibility === 'hidden') return false;
      if (cs.opacity === '0') return false;
      return true;
    }

    function shortText(el) {
      const raw = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      return raw.length > MAX_TEXT ? raw.slice(0, MAX_TEXT) + '…' : raw;
    }

    function getStyleTokens(cs, props) {
      const out = {};
      for (const p of props) {
        const v = cs[p];
        if (v && v !== '' && v !== 'none' && v !== 'normal' && v !== 'auto') out[p] = v;
      }
      return out;
    }

    function getPath(el) {
      const parts = [];
      let cur = el;
      while (cur && cur !== document.body.parentElement) {
        let seg = cur.tagName ? cur.tagName.toLowerCase() : '';
        if (cur.id) seg += '#' + cur.id;
        else if (cur.className && typeof cur.className === 'string' && cur.className.trim()) {
          seg += '.' + cur.className.trim().split(/\s+/).slice(0, 2).join('.');
        }
        parts.unshift(seg);
        cur = cur.parentElement;
      }
      return parts.join(' > ');
    }

    function walk(el, depth) {
      if (depth > MAX_DEPTH) return null;
      if (!el || el.nodeType !== 1) return null;
      if (!isVisible(el)) return null;

      const tag = el.tagName.toLowerCase();
      // Skip script/style/svg clutter
      if (['script', 'style', 'noscript', 'meta', 'link', 'head'].includes(tag)) return null;

      const cs = window.getComputedStyle(el);
      const layout = getStyleTokens(cs, LAYOUT_PROPS);
      const style = getStyleTokens(cs, STYLE_PROPS);

      const node = {
        path: getPath(el),
        tag,
        id: el.id || undefined,
        classList: el.classList.length ? Array.from(el.classList).join(' ') : undefined,
        role: el.getAttribute('role') || undefined,
        text: shortText(el) || undefined,
        layout: Object.keys(layout).length ? layout : undefined,
        style: Object.keys(style).length ? style : undefined,
      };

      // Clean up undefined keys
      Object.keys(node).forEach(k => node[k] === undefined && delete node[k]);

      if (depth < MAX_DEPTH) {
        const kids = [];
        let count = 0;
        for (const child of el.children) {
          if (count >= MAX_CHILDREN) break;
          const childNode = walk(child, depth + 1);
          if (childNode) { kids.push(childNode); count++; }
        }
        if (kids.length) node.children = kids;
      }

      return node;
    }

    try {
      const bodyNode = walk(document.body, 0);
      return {
        url: pageUrl || window.location.href,
        title: pageTitle || document.title,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        snapshot: bodyNode ? [bodyNode] : []
      };
    } catch (e) {
      return { error: e.message };
    }
  }
})();
