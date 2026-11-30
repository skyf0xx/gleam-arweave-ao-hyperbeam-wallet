// Slides each QR chip along its arrow once, when the arrow reaches the upper half of the screen. The return trip waits for the outbound one.
(() => {
  const flow = document.querySelector(".flow");
  const out = flow?.querySelector(".handoff-in");
  const back = flow?.querySelector(".handoff-back");
  if (!out || !back || !("IntersectionObserver" in window)) return;
  if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;

  flow.classList.add("has-motion");

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-sent");
      observer.unobserve(entry.target);
    }
  }, { rootMargin: "0px 0px -50% 0px" });

  out.addEventListener("animationend", () => observer.observe(back), { once: true });
  observer.observe(out);
})();
