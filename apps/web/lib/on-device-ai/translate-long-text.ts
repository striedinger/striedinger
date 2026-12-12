import { processBatch } from "../batch";
const maximumChunkCharacters = 1_000;

function splitIntoChunks(text: string) {
  const chunks: string[] = [];
  let chunk = "";
  for (const paragraph of text.split(/\n+/u)) {
    if (chunk && chunk.length + paragraph.length > maximumChunkCharacters) {
      chunks.push(chunk);
      chunk = "";
    }
    chunk = chunk ? `${chunk}\n${paragraph}` : paragraph;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

export async function translateLongText(
  translator: TranslatorSession,
  text: string,
  onText: (text: string) => void,
  signal: Readonly<AbortSignal>,
) {
  let translation = "";
  for await (const chunk of processBatch(splitIntoChunks(text))) {
    signal.throwIfAborted();

    const translatedChunk = await translator.translate(chunk, { signal });
    translation = translation ? `${translation}\n${translatedChunk}` : translatedChunk;
    onText(translation);
  }
  return translation;
}
