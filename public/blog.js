// yoke.is/blog posts: each figure's thumbnail opens its larger copy in a modal dialog. Esc closes it
// (the browser's own dialog behaviour), as do the close button and a click on the backdrop.
for (const open of document.querySelectorAll("[data-figure]")) {
  const dialog = document.getElementById(open.dataset.figure);
  if (!dialog) continue;
  open.addEventListener("click", () => {
    dialog.showModal();
    dialog.querySelector("[data-close]")?.focus();
  });
  dialog.querySelector("[data-close]")?.addEventListener("click", () => dialog.close());
  // A click on the dialog element itself, not its contents, lands on the backdrop.
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => open.focus());
}
