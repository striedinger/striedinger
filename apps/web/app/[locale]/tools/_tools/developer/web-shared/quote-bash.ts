export function quoteBash(text: string) {
  if (/^[\w%+,./:=@-]+$/u.test(text)) return text;
  return `'${text.replaceAll("'", String.raw`'\''`)}'`;
}
