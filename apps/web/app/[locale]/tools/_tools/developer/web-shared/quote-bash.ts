export function quoteBash(text: string) {
  if (/^[\w%+,./:=@-]+$/.test(text)) return text;
  return `'${text.replaceAll("'", String.raw`'\''`)}'`;
}
