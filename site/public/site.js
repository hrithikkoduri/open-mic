// The one thing the pages do: copy a command when its button is pressed.
for (const button of document.querySelectorAll("[data-copy]")) {
  const label = button.querySelector(".copy");
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
    } catch {
      return; // no clipboard here (an old browser, a page opened from disk): the command is still on screen to select
    }
    button.dataset.done = "";
    if (label) label.textContent = "copied";
    setTimeout(() => {
      delete button.dataset.done;
      if (label) label.textContent = "copy";
    }, 1600);
  });
}
