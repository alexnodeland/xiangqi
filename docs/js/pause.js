// Every moving picture has its own pause (WCAG 2.2.2), on any page that loads this: a loop (a <video data-loop> in a
// figure, and the live loop js/loops.js draws over it in the reader's design) and a live object standing on the page
// (an .obj[data-shot] in a figure, which js/story.js stands live). The pause is the site's one round button at the
// picture's foot (site.css .loopbtn): always there on a touch screen, and with a mouse while the picture is hovered or
// holds the focus, or while it is held. Each loop fetches its poster a screen ahead and plays as it reaches the screen,
// pausing away from it, so a phone doesn't download them all on arrival. With reduced motion, or on a slow or metered
// connection (Save-Data, 2G, 3G), none moves by itself and its button plays it. A held picture shows its still (the
// class "held", site.css) and carries data-held, with the xq:hold event, for the scripts that draw it.
(() => {
  const T = window.XQ_T || {}, t = s => T[s] || s;  // see src/i18n.py
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const net = navigator.connection || {};
  const slow = !!net.saveData || /(^|-)(2g|3g)$/.test(net.effectiveType || "");
  const PLAY = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 4.5v11l9-5.5z"/></svg>';
  const PAUSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4.5h2.6v11H6zM11.4 4.5H14v11h-2.6z"/></svg>';
  const moving = el => el.querySelector("video[data-loop], .obj[data-shot]");
  const held = fig => fig.classList.contains("held");
  function hold(fig, on) {
    const el = moving(fig), b = fig.querySelector(".loopbtn"), v = el.tagName === "VIDEO" ? el : null;
    fig.classList.toggle("held", on);
    if (on) el.dataset.held = "1"; else delete el.dataset.held;
    b.innerHTML = on ? PLAY : PAUSE;
    b.setAttribute("aria-label", on ? t("Play the loop") : t("Pause the loop"));
    if (v) { if (on) v.pause(); else if (v.dataset.near) v.play().catch(() => {}); }
    el.dispatchEvent(new CustomEvent("xq:hold", { bubbles: true, detail: { held: on } }));
  }
  const button = fig => { fig.classList.add("has-loop"); fig.insertAdjacentHTML("beforeend", '<button type="button" class="loopbtn"></button>'); };
  if ("IntersectionObserver" in window) {
    const ahead = new IntersectionObserver(es => es.forEach(({ target: v, isIntersecting: on }) => {
      if (on) { v.poster = v.dataset.poster; ahead.unobserve(v); }
    }), { rootMargin: "100% 0px" });
    const near = new IntersectionObserver(es => es.forEach(({ target: v, isIntersecting: on }) => {
      if (on) v.dataset.near = "1"; else delete v.dataset.near;
      if (on && !held(v.closest(".has-loop"))) v.play().catch(() => {}); else v.pause();
    }), { rootMargin: "25% 0px" });
    document.querySelectorAll("figure video[data-loop]").forEach(v => {
      const fig = v.closest("figure");
      button(fig); hold(fig, still || slow);
      ahead.observe(v); near.observe(v);
    });
  }
  // a standing object is its drawing until a live one comes (js/story.js stands it live, in the reader's design, as it
  // nears the screen: is-in); only then does it move, and only then has a pause. One that js/story.js won't move by
  // itself (reduced motion, a slow line: data-ask) has its button from the first, held, and plays when it is pressed
  document.querySelectorAll("figure .obj[data-shot]").forEach(o => {
    const fig = o.closest("figure");
    const add = held => { if (!fig.querySelector(".loopbtn")) { button(fig); hold(fig, held); } };
    if (o.classList.contains("is-in")) { add(false); return; }
    if (o.dataset.ask !== undefined) add(true);
    new MutationObserver((_, mo) => {
      if (o.dataset.ask !== undefined) add(true);
      if (!o.classList.contains("is-in")) return;
      mo.disconnect(); add(false);
    }).observe(o, { attributes: true, attributeFilter: ["class", "data-ask"] });
  });
  document.addEventListener("click", e => {
    const b = e.target.closest(".loopbtn"), fig = b && b.closest(".has-loop");
    if (fig) hold(fig, !held(fig));
  });
})();
