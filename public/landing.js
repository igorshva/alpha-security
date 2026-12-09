// Arrow keys move one section at a time, so the page can be presented like slides.
const slides = [...document.querySelectorAll(".slide")];

function currentIndex() {
  const middle = window.scrollY + window.innerHeight / 2;
  let index = 0;
  slides.forEach((slide, i) => {
    if (slide.offsetTop <= middle) index = i;
  });
  return index;
}

function go(step) {
  const target = slides[Math.min(slides.length - 1, Math.max(0, currentIndex() + step))];
  target.scrollIntoView({ behavior: "smooth", block: "start" });
}

document.addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (["ArrowDown", "ArrowRight", "PageDown"].includes(event.key)) {
    event.preventDefault();
    go(1);
  } else if (["ArrowUp", "ArrowLeft", "PageUp"].includes(event.key)) {
    event.preventDefault();
    go(-1);
  }
});
