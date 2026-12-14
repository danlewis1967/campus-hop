/**
 * PDF export uses the browser's own print engine ("Save as PDF"): free, no library,
 * real selectable text. The page title becomes the suggested file name.
 */
export function exportPdf(title: string, landscape: boolean) {
  const style = document.createElement('style');
  style.textContent = `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; }`;
  document.head.append(style);
  const before = document.title;
  document.title = title.replace(/[^\p{L}\p{N} -]/gu, ' ').replace(/\s+/g, ' ').trim();
  // Open folded-up session lists so they are included.
  const closed = [...document.querySelectorAll<HTMLDetailsElement>('main details:not([open])')];
  closed.forEach((d) => (d.open = true));
  const restore = () => {
    document.title = before;
    style.remove();
    closed.forEach((d) => (d.open = false));
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  window.print();
}
