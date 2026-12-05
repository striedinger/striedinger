export type LoremUnit = "paragraphs" | "sentences" | "words" | "items";
export type LoremFormat = "plain" | "html" | "markdown";
export type LoremWordSet = "classic" | "random";

export interface LoremOptions {
  count: number;
  format: LoremFormat;
  startWithLorem: boolean;
  unit: LoremUnit;
  wordSet: LoremWordSet;
}

const openingSentence =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";

const classicSentences = [
  openingSentence,
  "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
  "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.",
  "Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
  "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam.",
  "Eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.",
  "Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt.",
  "Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit.",
  "Sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
  "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur.",
  "Quis autem vel eum iure reprehenderit qui in ea voluptate velit esse quam nihil molestiae consequatur.",
  "Vel illum qui dolorem eum fugiat quo voluptas nulla pariatur.",
  "At vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis praesentium voluptatum deleniti atque corrupti.",
  "Quos dolores et quas molestias excepturi sint occaecati cupiditate non provident.",
  "Similique sunt in culpa qui officia deserunt mollitia animi, id est laborum et dolorum fuga.",
  "Et harum quidem rerum facilis est et expedita distinctio.",
  "Nam libero tempore, cum soluta nobis est eligendi optio cumque nihil impedit quo minus id quod maxime placeat facere possimus.",
  "Omnis voluptas assumenda est, omnis dolor repellendus.",
  "Temporibus autem quibusdam et aut officiis debitis aut rerum necessitatibus saepe eveniet ut et voluptates repudiandae sint et molestiae non recusandae.",
  "Itaque earum rerum hic tenetur a sapiente delectus, ut aut reiciendis voluptatibus maiores alias consequatur aut perferendis doloribus asperiores repellat.",
];

const latinWords = [
  ...new Set(
    classicSentences
      .join(" ")
      .toLowerCase()
      .replaceAll(/[^a-z ]/g, "")
      .split(" ")
      .filter(Boolean),
  ),
];

/** The longest output, so a large count cannot freeze the page. */
const maximumLoremCount = 500;

function pick<Item>(items: readonly Item[], random: () => number) {
  return items[Math.floor(random() * items.length)] ?? items[0];
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function createRandomSentence(random: () => number) {
  const length = 6 + Math.floor(random() * 10);
  const words = Array.from({ length }, function pickWord() {
    return pick(latinWords, random) ?? "lorem";
  });
  const commaIndex = length > 8 ? 3 + Math.floor(random() * (length - 6)) : -1;
  return `${capitalize(
    words
      .map(function punctuate(word, index) {
        return index === commaIndex ? `${word},` : word;
      })
      .join(" "),
  )}.`;
}

function createSentenceSource(options: LoremOptions, random: () => number) {
  let index = 0;
  return function nextSentence() {
    const position = index;
    index += 1;
    if (position === 0 && options.startWithLorem) return openingSentence;
    if (options.wordSet === "classic") {
      const offset = options.startWithLorem ? 0 : 1;
      return classicSentences[(position + offset) % classicSentences.length] ?? openingSentence;
    }
    return createRandomSentence(random);
  };
}

function takeWords(count: number, nextSentence: () => string) {
  const words: string[] = [];
  while (words.length < count) {
    words.push(...nextSentence().replaceAll(/[.,]/g, "").toLowerCase().split(" "));
  }
  const text = words.slice(0, count).join(" ");
  return capitalize(text);
}

function createParagraph(nextSentence: () => string, random: () => number) {
  const length = 3 + Math.floor(random() * 4);
  return Array.from({ length }, nextSentence).join(" ");
}

function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Generates placeholder text, starting with “Lorem ipsum dolor sit amet…” when asked. */
export function generateLorem(options: LoremOptions, random: () => number) {
  const count = Math.max(1, Math.min(maximumLoremCount, Math.floor(options.count) || 1));
  const nextSentence = createSentenceSource(options, random);

  switch (options.unit) {
    case "words": {
      const text = takeWords(count, nextSentence);
      return options.format === "html" ? `<p>${escapeHtml(text)}</p>` : text;
    }
    case "sentences": {
      const text = Array.from({ length: count }, nextSentence).join(" ");
      return options.format === "html" ? `<p>${escapeHtml(text)}</p>` : text;
    }
    case "paragraphs": {
      const paragraphs = Array.from({ length: count }, function createNext() {
        return createParagraph(nextSentence, random);
      });
      return options.format === "html"
        ? paragraphs
            .map(function wrap(paragraph) {
              return `<p>${escapeHtml(paragraph)}</p>`;
            })
            .join("\n")
        : paragraphs.join("\n\n");
    }
    case "items": {
      const items = Array.from({ length: count }, function createItem() {
        return nextSentence().replace(/\.$/, "");
      });
      if (options.format === "html") {
        return `<ul>\n${items
          .map(function wrap(item) {
            return `  <li>${escapeHtml(item)}</li>`;
          })
          .join("\n")}\n</ul>`;
      }
      return items
        .map(function prefix(item) {
          return options.format === "markdown" ? `- ${item}` : item;
        })
        .join("\n");
    }
  }
}
