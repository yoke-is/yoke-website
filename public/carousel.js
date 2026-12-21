// "Built on open source" carousel. The track is a native scroll-snap list, so it already works with
// touch, trackpad, Tab and arrow keys (the list is focusable). This only adds the previous/next
// buttons. It never advances on its own.
(() => {
  document.querySelectorAll(".carousel").forEach((carousel) => {
    const track = carousel.querySelector(".track");
    const [prev, next] = carousel.querySelectorAll(".carousel-btn");
    if (!track || !prev || !next) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");

    const step = () => {
      const slide = track.querySelector(".slide");
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      return slide ? slide.getBoundingClientRect().width + gap : track.clientWidth;
    };
    // aria-disabled rather than disabled, so a keyboard user who reaches the end keeps focus on the button.
    const setOff = (button, off) => button.setAttribute("aria-disabled", String(off));
    const update = () => {
      const max = track.scrollWidth - track.clientWidth - 1;
      setOff(prev, track.scrollLeft <= 1);
      setOff(next, track.scrollLeft >= max);
      const hide = max <= 0;
      if (hide && [prev, next].includes(document.activeElement)) track.focus({ preventScroll: true });   // don't drop focus to <body>
      prev.hidden = next.hidden = hide;
    };
    [prev, next].forEach((b) => b.addEventListener("click", () => {
      if (b.getAttribute("aria-disabled") === "true") return;
      track.scrollBy({ left: step() * Number(b.dataset.dir), behavior: reduce.matches ? "auto" : "smooth" });
    }));
    track.addEventListener("scroll", update, { passive: true });
    new ResizeObserver(update).observe(track);
    update();
  });
})();
