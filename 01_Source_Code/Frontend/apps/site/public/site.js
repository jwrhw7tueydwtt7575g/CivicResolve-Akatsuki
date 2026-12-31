const $ = (selector) => document.querySelector(selector);
const menu = $("#menu"),
  nav = $("#nav");
function toggle(open) {
  menu.setAttribute("aria-expanded", String(open));
  nav.classList.toggle("visible", open);
}
menu.onclick = () => toggle(!nav.classList.contains("visible"));
document.addEventListener("click", (event) => {
  if (!menu.contains(event.target)) toggle(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && nav.classList.contains("visible")) {
    toggle(false);
    menu.focus();
  }
});
$(".locale select").onchange = (event) => {
  const url = new URL(location.href);
  url.searchParams.set("lang", event.target.value);
  location.href = url.href;
};
const slides = [...document.querySelectorAll(".slide")],
  dialog = $("dialog");
let index = 0;
function show(n) {
  index = (n + slides.length) % slides.length;
  slides.forEach((slide, i) => {
    slide.hidden = i !== index;
    const h = slide.querySelector("h3");
    if (i === index) h.id = "slide-title";
    else h.removeAttribute("id");
  });
}
function open(n) {
  show(n);
  dialog.showModal();
}
$("#tour").onclick = () => open(0);
$("#preview").onclick = () => open(index);
$("#close").onclick = () => dialog.close();
$("#prev").onclick = () => show(index - 1);
$("#next").onclick = () => show(index + 1);
dialog.onkeydown = (event) => {
  if (event.key === "ArrowLeft") show(index - 1);
  if (event.key === "ArrowRight") show(index + 1);
};
let selected = 0;
dialog.onclose = () => {
  index = selected;
};
const steps = [...document.querySelectorAll(".step")];
steps.forEach(
  (btn, i) =>
    (btn.onclick = () => {
      if (selected === i) return open(i);
      selected = index = i;
      steps.forEach((step) =>
        step.setAttribute("aria-pressed", String(step === btn)),
      );
      const image = slides[i].querySelector("img");
      $("#preview img").src = image.src;
      $("#preview img").alt = image.alt;
    }),
);
const form = $("form"),
  output = $("output");
form.onsubmit = async (e) => {
  e.preventDefault();
  const button = form.querySelector("button");
  button.disabled = true;
  output.textContent = "…";
  try {
    const response = await fetch("/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    if (!response.ok) {
      output.textContent =
        response.status === 429
          ? output.dataset.wait
          : response.status === 422
            ? output.dataset.error
            : output.dataset.retry;
      return;
    }
    const { id } = await response.json();
    output.textContent = output.dataset.success + " " + id.slice(0, 8);
    form.reset();
  } catch {
    output.textContent = output.dataset.retry;
  } finally {
    button.disabled = false;
  }
};

$("#preview-zone").onchange = (event) => {
  for (const panel of document.querySelectorAll(".area-demo"))
    panel.hidden = panel.dataset.zone !== event.target.value;
};
