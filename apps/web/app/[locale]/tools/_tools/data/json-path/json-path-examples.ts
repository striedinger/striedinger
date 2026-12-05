/** A sample document for trying JSONPath queries. */
export const jsonPathSample = `{
  "store": {
    "book": [
      { "category": "reference", "author": "Nigel Rees", "title": "Sayings of the Century", "price": 8.95 },
      { "category": "fiction", "author": "Evelyn Waugh", "title": "Sword of Honour", "price": 12.99 },
      { "category": "fiction", "author": "Herman Melville", "title": "Moby Dick", "isbn": "0-553-21311-3", "price": 8.99 },
      { "category": "fiction", "author": "J. R. R. Tolkien", "title": "The Lord of the Rings", "isbn": "0-395-19395-8", "price": 22.99 }
    ],
    "bicycle": { "color": "red", "price": 19.95 }
  },
  "expensive": 10
}`;

/** Queries that show each part of the syntax against {@link jsonPathSample}. */
export const jsonPathExamples = [
  "$.store.book[*].author",
  "$..author",
  "$.store.*",
  "$.store..price",
  "$..book[2]",
  "$..book[-1]",
  "$..book[0,1]",
  "$..book[:2]",
  "$..book[::-1].title",
  "$..book[?(@.isbn)]",
  "$..book[?(@.price < 10)]",
  "$..book[?(@.price < 10 && @.category == 'fiction')].title",
  "$..book[?(@.price > $.expensive)].title",
  "$..book[?(@.author =~ /tolkien/i)]",
  "$..book[?(length(@.title) > 12)].title",
  "$.store.book.length()",
  "$..*",
] as const;
