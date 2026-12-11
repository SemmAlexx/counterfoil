const tabs = [...document.querySelectorAll("[role=tab]")];
function activate(tab, focus = false) {
  for (const item of tabs) {
    item.setAttribute("aria-selected", String(item === tab));
    item.tabIndex = item === tab ? 0 : -1;
  }
  const image = document.querySelector("#gallery-image");
  image.src = tab.dataset.src;
  image.alt =
    tab.dataset.label + " — actual product screen with synthetic data";
  document.querySelector("#gallery-caption").textContent = tab.dataset.label;
  document
    .querySelector("#product-screen")
    .setAttribute("aria-labelledby", tab.id);
  if (focus) tab.focus();
}
for (const [index, tab] of tabs.entries()) {
  tab.addEventListener("click", () => activate(tab));
  tab.addEventListener("keydown", (event) => {
    let next;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    activate(tabs[next], true);
  });
}
document.querySelector("#copy-command").addEventListener("click", async () => {
  const status = document.querySelector("#copy-status");
  try {
    await navigator.clipboard.writeText(
      document.querySelector("#install-command").textContent,
    );
    status.textContent =
      "Commands copied. Paste them in a terminal in the project folder.";
  } catch {
    status.textContent =
      "Copy is unavailable here. Select and copy the commands above.";
  }
});
