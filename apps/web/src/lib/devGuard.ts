/**
 * Development only. Some browser extensions write their own attributes into the page before React
 * starts, and throw their own errors inside it. React then reports a hydration mismatch and the
 * Next.js badge counts it as ours. This runs before hydration, takes those attributes back out and
 * ignores errors that come from an extension, so the badge only ever shows real problems.
 */
export const DEV_GUARD = `(() => {
  const theirs = /^(bis_|__processed_)/;
  const clean = (el) => { for (const n of el.getAttributeNames()) if (theirs.test(n)) el.removeAttribute(n); };
  const all = (root) => { if (root.nodeType !== 1) return; clean(root); root.querySelectorAll("*").forEach(clean); };
  all(document.documentElement);
  const seen = new MutationObserver((list) => {
    for (const m of list) m.type === "attributes" ? theirs.test(m.attributeName) && clean(m.target) : m.addedNodes.forEach(all);
  });
  seen.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
  setTimeout(() => seen.disconnect(), 15000);
  const foreign = (e) => {
    const from = String((e.reason && e.reason.stack) || (e.error && e.error.stack) || e.filename || "");
    if (/(chrome|moz|safari-web)-extension:/.test(from)) { e.stopImmediatePropagation(); e.preventDefault(); }
  };
  addEventListener("error", foreign, true);
  addEventListener("unhandledrejection", foreign, true);
})()`;
