// Enlarged view for the gallery: tap a photo to open it full screen, then use the arrows,
// arrow keys or a swipe to move between photos. Escape, the close button or tapping outside closes it.
// Without JavaScript, each photo is a plain link to its largest image.
const links = [...document.querySelectorAll(".gallery__link")];

if (links.length && typeof HTMLDialogElement === "function") {
  const dialog = document.createElement("dialog");
  dialog.className = "lightbox";
  dialog.setAttribute("aria-label", "Enlarged photo");
  dialog.innerHTML = `
    <figure class="lightbox__figure">
      <div class="lightbox__frame"></div>
      <figcaption class="lightbox__caption"><span class="lightbox__alt"></span> <span class="lightbox__count"></span></figcaption>
    </figure>
    <button class="lightbox__btn lightbox__close" type="button" aria-label="Close">×</button>
    <button class="lightbox__btn lightbox__prev" type="button" aria-label="Previous photo">‹</button>
    <button class="lightbox__btn lightbox__next" type="button" aria-label="Next photo">›</button>`;
  document.body.append(dialog);

  const frame = dialog.querySelector(".lightbox__frame");
  const alt = dialog.querySelector(".lightbox__alt");
  const count = dialog.querySelector(".lightbox__count");
  let current = 0;

  function show(index) {
    current = (index + links.length) % links.length;
    // Reuse the thumbnail's <picture> (AVIF + WebP at every size), asking for the screen-sized version.
    const picture = links[current].querySelector("picture").cloneNode(true);
    for (const el of picture.querySelectorAll("source, img")) el.setAttribute("sizes", "100vw");
    const img = picture.querySelector("img");
    img.loading = "eager";
    img.removeAttribute("decoding");
    frame.replaceChildren(picture);
    alt.textContent = img.alt;
    count.textContent = `${current + 1} of ${links.length}`;
  }

  links.forEach((link, i) =>
    link.addEventListener("click", (event) => {
      event.preventDefault();
      show(i);
      dialog.showModal();
    }),
  );

  dialog.querySelector(".lightbox__close").addEventListener("click", () => dialog.close());
  dialog.querySelector(".lightbox__prev").addEventListener("click", () => show(current - 1));
  dialog.querySelector(".lightbox__next").addEventListener("click", () => show(current + 1));

  // Tapping the dark backdrop (anywhere that isn't the photo or a button) closes it.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target === frame || event.target.classList.contains("lightbox__figure")) dialog.close();
  });

  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") show(current - 1);
    else if (event.key === "ArrowRight") show(current + 1);
  });

  // Horizontal swipe on touch screens.
  let startX = null;
  dialog.addEventListener("touchstart", (e) => { startX = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  dialog.addEventListener("touchend", (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
    startX = null;
  });
}
