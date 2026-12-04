// Is the reader's line slow? The same judgment js/story.js makes for the landing page's set, for the pages that load
// their models of themselves (Design's set, Build's pauses): Save-Data, or a 2G or 3G effectiveType; where
// navigator.connection is missing (Safari, Firefox), the page's own first downloads say how fast the line is (the
// document's, and any of the page's own files over 15 kB that came over it): a round trip over 300 ms, or under about
// 2 Mbps, is a slow one. On a slow line those models wait for the reader to ask for them (2026-12-03: Design fetched
// 2.4 MB of them, and Build's pauses three.js and theirs, before anything else on a slow phone line).
export function slow() {
  const c = navigator.connection;
  if (c) return !!(c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || ""));
  const es = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource").filter(e => e.name.startsWith(location.origin))]
    .filter(e => e.transferSize > 0 && e.responseStart > 0);
  if (!es.length) return false;
  const rtt = Math.min(...es.map(e => e.responseStart - e.requestStart));
  const big = es.filter(e => e.transferSize > 15000), rate = big.length ? Math.max(...big.map(e => e.transferSize / Math.max(1, e.responseEnd - e.responseStart))) : Infinity;
  return rtt > 300 || rate < 250;  // bytes a millisecond: 250 is 2 Mbps
}
