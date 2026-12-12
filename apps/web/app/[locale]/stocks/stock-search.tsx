"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CircleXFillIcon } from "@workspace/icons/circle-x-fill-icon";
import { SearchIcon } from "@workspace/icons/search-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useRouter } from "next/navigation";
import { use, useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";

import type { StockIdentity, StocksLabels } from "./types";

import { iosGlassClassName } from "../../../components/ios/ios-glass";

interface StockSearchProps {
  readonly getSearchHref: (query: string) => string;
  readonly initialQuery: string;
  readonly labels: StocksLabels;
  readonly onSelectStock: (stock: StockIdentity) => void;
  readonly searchResults: Promise<readonly StockIdentity[]>;
  readonly watchlist: readonly StockIdentity[];
}

const searchDelayMilliseconds = 180;

export function StockSearch({
  getSearchHref,
  initialQuery,
  labels,
  onSelectStock,
  searchResults: searchResultsPromise,
  watchlist,
}: StockSearchProps): React.JSX.Element {
  const searchResults = use(searchResultsPromise);
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [isOpen, setIsOpen] = useState(true);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isSearching, startSearchNavigation] = useTransition();
  const searchTimeoutRef = useRef<number | null>(null);
  const lastRequestedQueryRef = useRef(normalizeSearchQuery(initialQuery));
  const normalizedQuery = normalizeSearchQuery(query);
  const resultsMatchQuery = normalizedQuery === normalizeSearchQuery(initialQuery);
  const showSuggestions = isOpen && resultsMatchQuery && searchResults.length > 0;
  const activeIndex = highlightedIndex < searchResults.length ? highlightedIndex : -1;

  useEffect(function clearPendingSearchOnUnmount() {
    return function clearPendingSearch() {
      if (searchTimeoutRef.current !== null) {
        window.clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  useEffect(
    function synchronizeRequestedQuery() {
      lastRequestedQueryRef.current = normalizeSearchQuery(initialQuery);
    },
    [initialQuery],
  );

  function navigateToSearch(nextQuery: string) {
    const normalizedNextQuery = normalizeSearchQuery(nextQuery);
    if (normalizedNextQuery === lastRequestedQueryRef.current) return;
    lastRequestedQueryRef.current = normalizedNextQuery;
    startSearchNavigation(function showServerSuggestions() {
      router.replace(getSearchHref(normalizedNextQuery), { scroll: false });
    });
  }

  function scheduleSearch(nextQuery: string) {
    if (searchTimeoutRef.current !== null) {
      window.clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = window.setTimeout(function requestServerSuggestions() {
      searchTimeoutRef.current = null;
      navigateToSearch(nextQuery);
    }, searchDelayMilliseconds);
  }

  function chooseStock(stock: StockIdentity) {
    if (searchTimeoutRef.current !== null) {
      window.clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = null;
    }
    setQuery("");
    setIsOpen(false);
    setHighlightedIndex(-1);
    onSelectStock(stock);
  }

  function handleSearchKeys<EventType extends KeyboardEvent<HTMLInputElement>>(
    event: Readonly<EventType>,
  ) {
    if (event.key === "ArrowDown" && showSuggestions) {
      event.preventDefault();
      setHighlightedIndex(activeIndex >= searchResults.length - 1 ? 0 : activeIndex + 1);
      return;
    }
    if (event.key === "ArrowUp" && showSuggestions) {
      event.preventDefault();
      setHighlightedIndex(activeIndex <= 0 ? searchResults.length - 1 : activeIndex - 1);
      return;
    }
    if (event.key === "Escape") {
      setIsOpen(false);
      setHighlightedIndex(-1);
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    const selectedResult = showSuggestions ? searchResults[Math.max(0, activeIndex)] : null;
    if (selectedResult) {
      chooseStock(selectedResult);
      return;
    }
    navigateToSearch(query);
  }

  return (
    <search className="relative z-20">
      <label htmlFor="stock-search" className="sr-only">
        {labels.search}
      </label>
      <div className={cn("relative flex h-11 items-center rounded-full", iosGlassClassName)}>
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 size-4.5 text-ios-secondary-label"
          strokeWidth={2.4}
        />
        <input
          id="stock-search"
          name="q"
          type="text"
          role="combobox"
          aria-haspopup="grid"
          tabIndex={0}
          inputMode="search"
          enterKeyHint="search"
          value={query}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-autocomplete="list"
          aria-busy={isSearching}
          aria-controls="stock-suggestions"
          aria-expanded={showSuggestions}
          aria-activedescendant={activeIndex >= 0 ? `stock-suggestion-${activeIndex}` : undefined}
          aria-describedby="stock-search-help"
          placeholder={labels.searchPlaceholder}
          className="size-full min-w-0 rounded-full bg-transparent pr-16 pl-10 text-ios-body text-ios-label outline-none placeholder:text-ios-secondary-label"
          onFocus={function openSuggestions() {
            setIsOpen(true);
          }}
          onChange={function updateQuery(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            const nextQuery = event.currentTarget.value;
            setQuery(nextQuery);
            setIsOpen(true);
            setHighlightedIndex(-1);
            scheduleSearch(nextQuery);
          }}
          onKeyDown={handleSearchKeys}
        />
        {isSearching ? (
          <span
            aria-hidden="true"
            className="absolute right-10 size-3.5 animate-spin rounded-full border-2 border-ios-secondary-label border-r-transparent motion-reduce:animate-none"
          />
        ) : null}
        {query ? (
          <button
            type="button"
            aria-label={labels.close}
            className="absolute right-2 flex size-7 items-center justify-center rounded-full text-ios-tertiary-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 [&_svg]:size-4.5"
            onClick={function clearSearch() {
              setQuery("");
              setIsOpen(false);
              setHighlightedIndex(-1);
              navigateToSearch("");
            }}
          >
            <CircleXFillIcon />
          </button>
        ) : null}
      </div>
      <span id="stock-search-help" className="sr-only">
        {labels.searchHelp}
      </span>

      {showSuggestions ? (
        <div
          id="stock-suggestions"
          role="grid"
          aria-label={labels.search}
          className={cn(
            "absolute top-[calc(100%+0.5rem)] right-0 left-0 block max-h-80 w-full overflow-y-auto rounded-ios-xl p-1.5",
            "bg-ios-grouped-cell shadow-ios-floating",
          )}
        >
          <table className="block">
            <tbody className="block">
              {searchResults.map(function renderSuggestion(stock, index) {
                const isAdded = watchlist.some(function hasSymbol(item) {
                  return item.symbol === stock.symbol;
                });
                const isHighlighted = index === activeIndex;
                return (
                  <tr key={`${stock.symbol}-${stock.exchange}`} className="block">
                    <td
                      className="block"
                      aria-selected={isHighlighted}
                      id={`stock-suggestion-${index}`}
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        data-highlighted={isHighlighted || undefined}
                        className="flex w-full items-center justify-between gap-3 rounded-ios-lg px-3 py-2.5 text-left outline-none data-highlighted:bg-ios-fill"
                        onPointerEnter={function highlightSuggestion() {
                          setHighlightedIndex(index);
                        }}
                        onClick={function chooseSuggestion() {
                          chooseStock(stock);
                        }}
                      >
                        <span className="min-w-0">
                          <Text
                            as="span"
                            className="block text-ios-body font-semibold text-ios-label"
                          >
                            {stock.symbol}
                          </Text>
                          <Text
                            as="span"
                            numberOfLines={1}
                            className="block text-ios-footnote text-ios-secondary-label"
                          >
                            {stock.name} · {stock.exchange}
                          </Text>
                        </span>
                        {isAdded ? (
                          <CheckIcon
                            aria-hidden={false}
                            aria-label={labels.added}

                            className="size-4.5 shrink-0 text-ios-tint"
                            strokeWidth={2.6}
                          />
                        ) : null}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </search>
  );
}

function normalizeSearchQuery(query: string) {
  return query.trim().replaceAll(/\s+/gu, " ").slice(0, 40);
}
