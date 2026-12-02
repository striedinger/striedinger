import { describe, expect, it } from "vitest";

import { createHistory, recordChange, redo, undo } from "./edit-history";

describe("edit history", function () {
  it("undoes and redoes changes in order", function () {
    let history = createHistory(0);
    history = recordChange(history, 1);
    history = recordChange(history, 2);
    history = undo(history);
    expect(history.present).toBe(1);
    history = undo(history);
    expect(history.present).toBe(0);
    expect(undo(history)).toBe(history);
    history = redo(redo(history));
    expect(history.present).toBe(2);
    expect(redo(history)).toBe(history);
  });

  it("merges consecutive changes with the same key into one step", function () {
    let history = createHistory(0);
    history = recordChange(history, 10, "brightness");
    history = recordChange(history, 20, "brightness");
    history = recordChange(history, 30, "brightness");
    expect(undo(history).present).toBe(0);
    history = recordChange(history, 5, "contrast");
    expect(undo(history).present).toBe(30);
  });

  it("starts a new step for the same key after an undo", function () {
    let history = createHistory(0);
    history = recordChange(history, 10, "brightness");
    history = undo(history);
    history = recordChange(history, 20, "brightness");
    expect(history.past).toEqual([0]);
  });

  it("drops the redo stack when a new change is made", function () {
    let history = createHistory("a");
    history = recordChange(history, "b");
    history = undo(history);
    history = recordChange(history, "c");
    expect(redo(history).present).toBe("c");
  });
});
