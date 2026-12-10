import qrcode from "qrcode-generator";

/** A QR code for some text, as one SVG path in a square `size` modules wide (draw it with viewBox `0 0 size size`). */
export function qrPath(text: string) {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  let path = "";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
  }
  return { size, path };
}
