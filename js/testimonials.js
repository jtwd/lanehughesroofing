// Shows the testimonials below the featured one as a carousel, one at a time.
// The track is a native scroller with scroll snapping, so swiping and arrow keys come from the browser;
// this adds the previous/next buttons and the count. It never moves by itself.
// Without JavaScript, all the testimonials are listed.
const track = document.querySelector(".quotes");
const slides = track ? [...track.children] : [];

if (slides.length > 1) {
  const carousel = document.createElement("div");
  carousel.className = "carousel";
  carousel.setAttribute("role", "group");
  carousel.setAttribute("aria-roledescription", "carousel");
  carousel.setAttribute("aria-label", "More testimonials");
  track.before(carousel);
  carousel.append(track);
  carousel.insertAdjacentHTML("afterbegin", `
    <div class="carousel__controls">
      <button class="carousel__btn" type="button" aria-label="Previous testimonial">‹</button>
      <button class="carousel__btn" type="button" aria-label="Next testimonial">›</button>
      <span class="carousel__count" aria-live="polite"></span>
    </div>`);
  track.tabIndex = 0;
  track.setAttribute("role", "group");
  track.setAttribute("aria-label", "Testimonials, scroll sideways for more");

  const [prev, next] = carousel.querySelectorAll("button");
  const count = carousel.querySelector(".carousel__count");
  const offset = (i) => slides[i].offsetLeft - slides[0].offsetLeft;
  let current = 0;

  function update(index) {
    current = index;
    const text = `${index + 1} of ${slides.length}`;
    if (count.textContent !== text) count.textContent = text;
  }

  function go(index) {
    update((index + slides.length) % slides.length);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: offset(current), behavior: calm ? "instant" : "smooth" });
  }

  prev.addEventListener("click", () => go(current - 1));
  next.addEventListener("click", () => go(current + 1));

  // After a swipe, wait for the scrolling to settle, then work out which one is showing.
  let timer;
  track.addEventListener("scroll", () => {
    clearTimeout(timer);
    timer = setTimeout(() => update(Math.round(track.scrollLeft / offset(1))), 120);
  }, { passive: true });

  update(0);
}
