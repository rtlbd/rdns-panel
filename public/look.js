// Before the page is drawn, so that it doesn't flash. "auto" follows the device.
(() => {
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const read = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const show = () => {
    const theme = read("theme");
    root.dataset.theme = theme === "dark" || (theme !== "light" && dark.matches) ? "dark" : "light";
    // The bar of the browser on phones
    document.querySelector("meta[name=theme-color]")?.setAttribute("content", root.dataset.theme === "dark" ? "#111317" : "#ffffff");
  };
  root.lang = read("lang") === "en" ? "en" : "bn";
  dark.addEventListener("change", show);
  addEventListener("look", show);
  show();
})();
