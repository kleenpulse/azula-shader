/** A canvas for a picture that fills a part of the page. As a block it leaves no gap for letters below it. */
export function createCanvasElement(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  return canvas;
}
