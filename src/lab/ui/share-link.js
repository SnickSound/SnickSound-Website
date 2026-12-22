/**
 * The page's address kept in step with the lab, and the button that copies it.
 * @param {{ encode: () => string, button: HTMLElement, toast: (text: string) => void, quietMs?: number }} o
 * @returns {() => void} call on every change. Browsers limit how often the address may change, so it is
 *          written after a pause, and a refusal is ignored
 */
export function createShareLink({ encode, button, toast, quietMs = 300 }) {
  let timer = 0;
  const show = (url) => { try { history.replaceState(null, "", url); } catch { /* too often: the next change writes it */ } };
  button.addEventListener("click", async () => {
    const url = `${location.origin}${location.pathname}?${encode()}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      show(url);
      toast("Copy the link from the address bar");
    }
  });
  return () => {
    clearTimeout(timer);
    timer = setTimeout(() => show(`${location.pathname}?${encode()}${location.hash}`), quietMs);
  };
}
