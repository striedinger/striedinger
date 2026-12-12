export function rot13(text: string) {
  return text.replaceAll(/[a-z]/giu, function rotateLetter(letter) {
    const base = letter <= "Z" ? 65 : 97;
    return String.fromCodePoint((((letter.codePointAt(0) ?? base) - base + 13) % 26) + base);
  });
}

export function rot47(text: string) {
  return text.replaceAll(/[!-~]/gu, function rotateCharacter(character) {
    return String.fromCodePoint((((character.codePointAt(0) ?? 33) - 33 + 47) % 94) + 33);
  });
}
