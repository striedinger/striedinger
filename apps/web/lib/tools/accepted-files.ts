function matchesAcceptToken(file: File, token: string) {
  if (token === "*/*") return true;
  if (token.startsWith(".")) return file.name.toLowerCase().endsWith(token);
  if (token.endsWith("/*")) return file.type.toLowerCase().startsWith(token.slice(0, -1));
  return file.type.toLowerCase() === token;
}

export function filterAcceptedFiles(files: readonly File[], accept: string) {
  const tokens = accept
    .split(",")
    .map(function normalizeToken(token) {
      return token.trim().toLowerCase();
    })
    .filter(Boolean);
  if (tokens.length === 0) return [...files];
  return files.filter(function isAccepted(file) {
    return (
      file.type === "" ||
      tokens.some(function matchesToken(token) {
        return matchesAcceptToken(file, token);
      })
    );
  });
}
