export const ImageUtils = {
  /** An address that is the picture itself, written out, for a file of text that shall hold it. */
  getDataURL(image: HTMLImageElement | HTMLCanvasElement | ImageBitmap | ImageData, type = "image/png"): string {
    if ("src" in image && /^data:/i.test(image.src)) return image.src;
    if (image instanceof HTMLCanvasElement) return image.toDataURL(type);
    const { width, height } = image;
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const pen = canvas.getContext("2d")!;
    if (image instanceof ImageData) pen.putImageData(image, 0, 0);
    else pen.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL(type);
  },
};
