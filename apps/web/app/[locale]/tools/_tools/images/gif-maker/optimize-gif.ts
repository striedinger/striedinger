/** Shrinks a GIF with gifsicle's optimizer, optionally with lossy LZW compression. */
export async function optimizeGif(gif: Blob, lossy: number) {
  const { default: gifsicle } = await import("gifsicle-wasm-browser");
  const options = lossy > 0 ? `-O3 --lossy=${Math.round(lossy)}` : "-O3";
  const [output] = await gifsicle.run({
    input: [{ file: gif, name: "input.gif" }],
    command: [`${options} input.gif -o /out/output.gif`],
  });
  return output ? new Blob([output], { type: "image/gif" }) : gif;
}
