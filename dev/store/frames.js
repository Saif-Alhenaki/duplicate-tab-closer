// Sizes every <iframe data-fit> to its page and marks the picture ready (dev tooling, never shipped).
(async () => {
  const frames = Array.from(document.querySelectorAll("iframe"));
  await Promise.all(
    frames.map(async (f) => {
      for (let i = 0; i < 100; i++) {
        const d = f.contentDocument;
        if (d && d.readyState === "complete" && d.body && d.body.dataset.ready === "1") break;
        await new Promise((r) => setTimeout(r, 50));
      }
      if (f.hasAttribute("data-fit")) f.style.height = f.contentDocument.documentElement.scrollHeight + "px";
    }),
  );
  await new Promise((r) => setTimeout(r, 150)); // let the dark rewrite and layout settle
  document.body.dataset.ready = "1";
})();
