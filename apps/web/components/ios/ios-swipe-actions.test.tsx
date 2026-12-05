import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { IosSwipeActions } from "./ios-swipe-actions";

function renderRow() {
  const pin = vi.fn<() => void>();
  const remove = vi.fn<() => void>();
  const move = vi.fn<() => void>();
  render(
    <>
      <IosSwipeActions
        leadingActions={[
          { id: "pin", label: "Pin", icon: null, colorClassName: "", onSelect: pin },
        ]}
        trailingActions={[
          { id: "delete", label: "Delete", icon: null, colorClassName: "", onSelect: remove },
          { id: "move", label: "Move", icon: null, colorClassName: "", onSelect: move },
        ]}
      >
        <button type="button">Groceries</button>
      </IosSwipeActions>
      <button type="button">Elsewhere</button>
    </>,
  );
  return { move, pin, remove, row: screen.getByRole("button", { name: "Groceries" }) };
}

describe("IosSwipeActions", function () {
  it("keeps hidden actions out of the keyboard and accessibility tree", function () {
    renderRow();

    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pin" })).not.toBeInTheDocument();
  });

  it("reveals trailing actions with Left Arrow and runs the focused action", async function () {
    const { move, row } = renderRow();
    row.focus();

    fireEvent.keyDown(row, { key: "ArrowLeft" });

    const moveAction = await screen.findByRole("button", { name: "Move" });
    expect(moveAction).toHaveFocus();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();

    fireEvent.click(moveAction);

    expect(move).toHaveBeenCalledOnce();
    expect(row).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Move" })).not.toBeInTheDocument();
  });

  it("reveals leading actions with Right Arrow", async function () {
    const { row } = renderRow();
    row.focus();

    fireEvent.keyDown(row, { key: "ArrowRight" });

    expect(await screen.findByRole("button", { name: "Pin" })).toHaveFocus();
  });

  it("closes with Escape and returns focus to the row", async function () {
    const { remove, row } = renderRow();
    row.focus();
    fireEvent.keyDown(row, { key: "ArrowLeft" });
    const moveAction = await screen.findByRole("button", { name: "Move" });

    fireEvent.keyDown(moveAction, { key: "Escape" });

    expect(row).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
  });

  it("closes when focus moves outside the row", async function () {
    const { row } = renderRow();
    row.focus();
    fireEvent.keyDown(row, { key: "ArrowLeft" });
    const moveAction = await screen.findByRole("button", { name: "Move" });

    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
    fireEvent.focusOut(moveAction, { relatedTarget: elsewhere });

    expect(screen.queryByRole("button", { name: "Move" })).not.toBeInTheDocument();
  });
});
