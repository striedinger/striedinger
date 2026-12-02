/** Quotes a word for bash, using single quotes when it holds anything special. */
export function quoteBash(text: string) {
  if (/^[\w%+,./:=@-]+$/.test(text)) return text;
  return `'${text.replaceAll("'", String.raw`'\''`)}'`;
}
