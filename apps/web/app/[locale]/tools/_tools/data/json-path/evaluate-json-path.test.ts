import { describe, expect, it } from "vitest";

import { formatJsonPath } from "../shared/format-json-path";
import { evaluateJsonPath, JsonPathSyntaxError } from "./evaluate-json-path";

const store = {
  store: {
    book: [
      { category: "reference", author: "Nigel Rees", title: "Sayings", price: 8.95 },
      { category: "fiction", author: "Evelyn Waugh", title: "Sword", price: 12.99 },
      {
        category: "fiction",
        author: "Herman Melville",
        title: "Moby Dick",
        isbn: "0-553",
        price: 8.99,
      },
      {
        category: "fiction",
        author: "J. R. R. Tolkien",
        title: "The Lord",
        isbn: "0-395",
        price: 22.99,
      },
    ],
    bicycle: { color: "red", price: 19.95 },
    "odd key": 1,
  },
  expensive: 10,
};

function values(path: string) {
  return evaluateJsonPath(store, path).matches.map(function selectValue(match) {
    return match.value;
  });
}

function paths(path: string) {
  return evaluateJsonPath(store, path).matches.map(function selectPath(match) {
    return formatJsonPath(match.path);
  });
}

describe("evaluateJsonPath", function () {
  it("selects children with dot and bracket notation", function () {
    expect(values("$.store.bicycle.color")).toEqual(["red"]);
    expect(values("$['store']['odd key']")).toEqual([1]);
    expect(values('$.store["bicycle"].price')).toEqual([19.95]);
    expect(paths("$.store.book[-1].title")).toEqual(["$.store.book[3].title"]);
  });

  it("supports wildcards, recursive descent, and unions", function () {
    expect(values("$.store.book[*].author")).toHaveLength(4);
    expect(values("$..price")).toEqual([8.95, 12.99, 8.99, 22.99, 19.95]);
    expect(values("$.store.book[0,2].price")).toEqual([8.95, 8.99]);
    expect(values("$.store.bicycle[*]")).toEqual(["red", 19.95]);
    expect(paths("$..book[1]")).toEqual(["$.store.book[1]"]);
  });

  it("slices arrays with start, end, and step", function () {
    expect(values("$.store.book[1:3].price")).toEqual([12.99, 8.99]);
    expect(values("$.store.book[-2:].price")).toEqual([8.99, 22.99]);
    expect(values("$.store.book[::2].price")).toEqual([8.95, 8.99]);
    expect(values("$.store.book[::-1].price")).toEqual([22.99, 8.99, 12.99, 8.95]);
  });

  it("filters with comparisons, logic, existence, and regular expressions", function () {
    expect(values("$.store.book[?(@.price < 10)].title")).toEqual(["Sayings", "Moby Dick"]);
    expect(values("$.store.book[?(@.price < 10 && @.category == 'fiction')].title")).toEqual([
      "Moby Dick",
    ]);
    expect(values("$.store.book[?@.isbn].title")).toEqual(["Moby Dick", "The Lord"]);
    expect(values("$.store.book[?(!@.isbn)].title")).toEqual(["Sayings", "Sword"]);
    expect(values("$.store.book[?(@.price > $.expensive)].price")).toEqual([12.99, 22.99]);
    expect(values("$.store.book[?(@.author =~ /^h/i)].title")).toEqual(["Moby Dick"]);
    expect(values("$..book[?(@.price == 8.95 || @.title == 'Sword')].price")).toEqual([
      8.95, 12.99,
    ]);
  });

  it("evaluates length() in filters and at the end of a path", function () {
    expect(values("$.store.book[?(length(@.title) > 7)].title")).toEqual(["Moby Dick", "The Lord"]);
    expect(values("$.store.book.length()")).toEqual([4]);
    expect(values("$.store.book[*].price.length()")).toEqual([]);
    expect(values("$.store.bicycle.keys()")).toEqual([["color", "price"]]);
  });

  it("rejects malformed expressions with the position of the problem", function () {
    expect(function evaluateBroken() {
      return evaluateJsonPath(store, "$.store[");
    }).toThrow(JsonPathSyntaxError);
    expect(function evaluateIncomplete() {
      return evaluateJsonPath(store, "$.store.book[?(@.price <)]");
    }).toThrow(expect.objectContaining({ position: 24 }));
  });
});
