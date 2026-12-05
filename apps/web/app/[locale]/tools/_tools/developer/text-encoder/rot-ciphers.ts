/** Rotates Latin letters by 13 places; applying it twice restores the text. */
export function rot13(text: string) {
  return text.replaceAll(/[a-z]/gi, function rotateLetter(letter) {
    const base = letter <= "Z" ? 65 : 97;
    return String.fromCodePoint((((letter.codePointAt(0) ?? base) - base + 13) % 26) + base);
  });
}

/** Rotates the printable ASCII characters `!` to `~` by 47 places. */
export function rot47(text: string) {
  return text.replaceAll(/[!-~]/g, function rotateCharacter(character) {
    return String.fromCodePoint((((character.codePointAt(0) ?? 33) - 33 + 47) % 94) + 33);
  });
}
