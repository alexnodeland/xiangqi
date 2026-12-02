// The rail (site.css .rail): a long page's chapters, on the Learn and Build pages. The chapter in view is marked (its
// link aria-current, the position marks round it), and in the compact index (under 1024 px, or a short screen) the
// button names it and opens the list as a sheet, which a choice, Escape or a tap elsewhere closes. Plain links work
// without it.
(() => {
  for (const rail of document.querySelectorAll("nav.rail")) {
    const links = [...rail.querySelectorAll(".rail-list a[href^='#']")], now = rail.querySelector(".rail-now");
    const mark = now.querySelector(".rn-mark"), label = now.querySelector(".rn-name");
    const open = on => { rail.classList.toggle("open", on); now.setAttribute("aria-expanded", String(on)); };
    const current = a => {
      links.forEach(x => x.toggleAttribute("aria-current", x === a));
      if (a) { mark.innerHTML = a.querySelector(".rk").innerHTML; label.textContent = a.querySelector(".rl").textContent; }
    };
    if ("IntersectionObserver" in window) {
      const seen = new IntersectionObserver(es => es.forEach(en => {
        if (en.isIntersecting) current(links.find(a => a.hash === "#" + en.target.id));
      }), { rootMargin: "-40% 0px -55% 0px" });
      links.forEach(a => { const el = document.getElementById(a.hash.slice(1)); if (el) seen.observe(el); });
    }
    now.addEventListener("click", () => open(!rail.classList.contains("open")));
    rail.addEventListener("click", e => { if (e.target.closest(".rail-list a")) open(false); });
    addEventListener("keydown", e => { if (e.key === "Escape" && rail.classList.contains("open")) { open(false); now.focus(); } });
    addEventListener("pointerdown", e => { if (rail.classList.contains("open") && !rail.contains(e.target)) open(false); });
  }
})();
