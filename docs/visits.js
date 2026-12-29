/*
 * 访问量：由第三方服务 Vercount（vercount.one）累计。
 * 只在正式网址上计数，本地预览不会计入；服务不可用时隐藏这一栏。
 */
(() => {
  const HOST = "xjtu-asic.github.io";
  const PAGE = "https://xjtu-asic.github.io/xjtu-autonomous-chip/";
  const API = "https://events.vercount.one/api/v2/log";
  const SEEN = "xjtu-asic-visited";

  const box = document.getElementById("visits");
  if (!box || location.hostname !== HOST) return;

  const storage = {
    seen() {
      try {
        return localStorage.getItem(SEEN) === "1";
      } catch {
        return false;
      }
    },
    mark() {
      try {
        localStorage.setItem(SEEN, "1");
      } catch {
        /* 浏览器禁用了本地存储时，每次访问都按新访客计 */
      }
    },
  };

  async function count() {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 8000);
    try {
      const response = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: PAGE, isNewUv: !storage.seen() }),
        referrerPolicy: "origin",
        signal: abort.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { data } = await response.json();
      const views = Number(data?.page_pv);
      const visitors = Number(data?.site_uv);
      if (!(views > 0) || !(visitors >= 0)) throw new Error("unexpected response");
      storage.mark();
      document.getElementById("visits-pv").textContent = views.toLocaleString("en-US");
      document.getElementById("visits-uv").textContent = visitors.toLocaleString("en-US");
    } catch {
      box.hidden = true;
    } finally {
      clearTimeout(timer);
    }
  }

  count();
})();
