"use client";
import type * as React from "react";
import type { KeyboardEvent } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CalculatorAction, CalculatorKey } from "./calculator-keys";
import type { ScientificCalculatorMessageKey } from "./scientific-calculator-messages";

import { formatPrecise, toPlainNumber } from "../shared/calculator-format";
import { nextItemId } from "../shared/list-items";
import { CalculatorHistory, type CalculationRecord } from "./calculator-history";
import { CalculatorKeyButton } from "./calculator-key-button";
import { basicKeys, getScientificKeys } from "./calculator-keys";
import { evaluateExpression, type AngleUnit } from "./expression";

function randomFraction() {
  const [randomInteger = 0] = crypto.getRandomValues(new Uint32Array(1));
  return Number((randomInteger / 2 ** 32).toFixed(10));
}

interface ScientificCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<ScientificCalculatorMessageKey>;
}

interface Selection {
  readonly end: number;
  readonly start: number;
}

const maxHistory = 50;
const continuingPattern = /^(?:[+−\-×÷*/^!%)]| mod )/u;
const keyboardInserts: Readonly<Record<string, string>> = {
  "*": "×",
  "/": "÷",
  "-": "−",
};

export function ScientificCalculator({
  locale,
  messages,
}: ScientificCalculatorProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);
  const selectionRef = useRef<Selection | null>(null);
  const [expression, setExpression] = useState("");
  const [angleUnit, setAngleUnit] = useState<AngleUnit>("deg");
  const [isSecond, setIsSecond] = useState(false);
  const [answer, setAnswer] = useState(0);
  const [memory, setMemory] = useState(0);
  const [history, setHistory] = useState<readonly CalculationRecord[]>([]);
  const [isShowingResult, setIsShowingResult] = useState(false);
  const [errorKey, setErrorKey] = useState<ScientificCalculatorMessageKey | null>(null);
  const [pendingCaret, setPendingCaret] = useState<number | null>(null);

  useEffect(
    function restoreCaret() {
      const input = inputRef.current;
      if (pendingCaret === null || !input || document.activeElement !== input) return;
      input.setSelectionRange(pendingCaret, pendingCaret);
    },
    [pendingCaret],
  );

  const context = { angleUnit, answer };
  const preview = expression && !isShowingResult ? evaluateExpression(expression, context) : null;

  function currentValue() {
    if (isShowingResult) return answer;
    const result = evaluateExpression(expression, context);
    return result.ok ? result.value : answer;
  }

  function updateExpression(nextExpression: string, caret: number | null) {
    setExpression(nextExpression);
    setErrorKey(null);
    setIsShowingResult(false);
    selectionRef.current = caret === null ? null : { start: caret, end: caret };
    setPendingCaret(caret);
  }

  function insertText(text: string) {
    if (isShowingResult) {
      const base = continuingPattern.test(text) ? expression : "";
      updateExpression(base + text, null);
      return;
    }
    const selection = selectionRef.current ?? { start: expression.length, end: expression.length };
    const nextExpression =
      expression.slice(0, selection.start) + text + expression.slice(selection.end);
    updateExpression(nextExpression, selection.start + text.length);
  }

  function deleteBackward() {
    if (isShowingResult) {
      updateExpression("", null);
      return;
    }
    const selection = selectionRef.current ?? { start: expression.length, end: expression.length };
    if (selection.start !== selection.end) {
      updateExpression(
        expression.slice(0, selection.start) + expression.slice(selection.end),
        selection.start,
      );
      return;
    }
    if (selection.start === 0) return;
    updateExpression(
      expression.slice(0, selection.start - 1) + expression.slice(selection.start),
      selection.start - 1,
    );
  }

  function evaluate() {
    if (!expression.trim() || isShowingResult) return;
    const result = evaluateExpression(expression, context);
    if (!result.ok) {
      setErrorKey(result.error === "syntax" ? "Syntax error" : "Math error");
      return;
    }
    setHistory(
      [{ id: nextItemId(history), expression, value: result.value }, ...history].slice(
        0,
        maxHistory,
      ),
    );
    setAnswer(result.value);
    setExpression(toExpressionNumber(result.value));
    selectionRef.current = null;
    setIsShowingResult(true);
    setErrorKey(null);
  }

  function insertNumber(value: number) {
    const text = toExpressionNumber(value);
    insertText(value < 0 ? `(${text})` : text);
  }

  function runAction(action: CalculatorAction) {
    switch (action) {
      case "toggle-second":
        setIsSecond(!isSecond);
        return;
      case "toggle-angle":
        setAngleUnit(angleUnit === "deg" ? "rad" : "deg");
        return;
      case "memory-clear":
        setMemory(0);
        return;
      case "memory-recall":
        insertNumber(memory);
        return;
      case "memory-add":
        setMemory(memory + currentValue());
        return;
      case "memory-subtract":
        setMemory(memory - currentValue());
        return;
      case "clear":
        updateExpression("", null);
        return;
      case "delete":
        deleteBackward();
        return;
      case "evaluate":
        evaluate();
        return;
      case "random":
        insertNumber(randomFraction());
    }
  }

  function pressKey(key: CalculatorKey) {
    if (key.action) runAction(key.action);
    else if (key.insert !== undefined) {
      insertText(key.insert);
      if (isSecond && key.tone === "function") setIsSecond(false);
    }
  }

  function handleKeypadKeyDown<EventType extends KeyboardEvent<HTMLButtonElement>>(
    event: Readonly<EventType>,
  ) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Enter" || event.key === "=") {
      event.preventDefault();
      evaluate();
    } else if (event.key === "Backspace") {
      event.preventDefault();
      deleteBackward();
    } else if (event.key === "Escape") {
      updateExpression("", null);
    } else if (/^[\d.+\-*/^()%!]$/u.test(event.key)) {
      event.preventDefault();
      insertText(keyboardInserts[event.key] ?? event.key);
    }
  }

  function renderKey(key: CalculatorKey) {
    const isAngleKey = key.action === "toggle-angle";
    return (
      <CalculatorKeyButton
        key={key.id}
        label={isAngleKey ? angleUnit.toUpperCase() : key.label}
        ariaLabel={
          isAngleKey
            ? angleUnit === "deg"
              ? messages["Switch to radians"]
              : messages["Switch to degrees"]
            : key.ariaLabel
              ? messages[key.ariaLabel]
              : undefined
        }
        isActive={key.action === "toggle-second" ? isSecond : undefined}
        tone={key.tone}
        wide={key.wide}
        onKeyDown={handleKeypadKeyDown}
        onPress={function pressCalculatorKey() {
          pressKey(key);
        }}
      />
    );
  }

  const statusItems = [
    angleUnit === "deg" ? messages.Degrees : messages.Radians,
    ...(isSecond ? ["2nd"] : []),
    ...(memory === 0 ? [] : [`${messages.Memory}: ${formatPrecise(locale, memory)}`]),
  ];

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-1 rounded-ios-xl bg-ios-grouped-cell px-4 pt-3 pb-4">
        <Text as="p" className="text-ios-caption1 text-ios-secondary-label">
          {statusItems.join(" · ")}
        </Text>
        <input
          ref={inputRef}
          type="text"
          aria-label={messages.Expression}
          aria-invalid={errorKey ? true : undefined}
          value={expression}
          placeholder="0"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={cn(
            "w-full bg-transparent text-right font-mono text-ios-title1 text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label",
            isShowingResult && "font-sans font-semibold",
          )}
          onChange={function typeExpression<EventType extends React.ChangeEvent<HTMLInputElement>>(
            event: Readonly<EventType>,
          ) {
            const { selectionStart, selectionEnd, value } = event.currentTarget;
            setExpression(value);
            setErrorKey(null);
            setIsShowingResult(false);
            selectionRef.current = {
              start: selectionStart ?? value.length,
              end: selectionEnd ?? value.length,
            };
          }}
          onSelect={function trackSelection<
            EventType extends React.SyntheticEvent<HTMLInputElement>,
          >(event: Readonly<EventType>) {
            const { selectionStart, selectionEnd, value } = event.currentTarget;
            selectionRef.current = {
              start: selectionStart ?? value.length,
              end: selectionEnd ?? value.length,
            };
          }}
          onKeyDown={function handleInputKeyDown<
            EventType extends React.KeyboardEvent<HTMLInputElement>,
          >(event: Readonly<EventType>) {
            if (event.key === "Enter") {
              event.preventDefault();
              evaluate();
            } else if (event.key === "Escape") {
              updateExpression("", null);
            }
          }}
        />
        <Text
          as="p"
          aria-live="polite"
          className={cn(
            "min-h-6 text-right text-ios-body tabular-nums",
            errorKey ? "text-ios-red" : "text-ios-secondary-label",
          )}
        >
          {errorKey
            ? messages[errorKey]
            : isShowingResult
              ? formatPrecise(locale, answer)
              : preview?.ok === true
                ? `= ${formatPrecise(locale, preview.value)}`
                : ""}
        </Text>
      </section>
      <div className="grid gap-3 lg:grid-cols-2">
        <fieldset aria-label={messages["Scientific functions"]} className="grid grid-cols-6 gap-2">
          {getScientificKeys(isSecond).map(function mapRenderKey(entryValue) {
            return renderKey(entryValue);
          })}
        </fieldset>
        <fieldset aria-label={messages.Keypad} className="grid grid-cols-4 gap-2">
          {basicKeys.map(function mapRenderKey(entryValue) {
            return renderKey(entryValue);
          })}
        </fieldset>
      </div>
      <Text className="px-1 text-ios-footnote text-ios-secondary-label">
        {messages["Type an expression or use the keypad. Press Enter to calculate."]}
      </Text>
      <CalculatorHistory
        locale={locale}
        history={history}
        heading={messages.History}
        emptyLabel={messages["No calculations yet."]}
        clearLabel={messages.Clear}
        insertLabel={messages["Insert result {value}"]}
        onInsert={insertNumber}
        onClear={function clearHistory() {
          setHistory([]);
        }}
      />
    </div>
  );
}

function toExpressionNumber(value: number) {
  return toPlainNumber(value, 15).replace(/e\+?/u, "E").replace(/^-/u, "−");
}
