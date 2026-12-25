import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CanvasOperation, SharedStroke } from "./shared-stroke";

import { itemAt } from "../../../lib/values";
import { POST } from "../../canvas-strokes.json/route";
import { loadCanvasSnapshot } from "./load-canvas-snapshot";
import { OperationSaver } from "./operation-saver";
import { saveCanvasOperations } from "./save-canvas-operations";
import { createSharedStroke, decodePoints, parseOperations } from "./shared-stroke";

const { isRateLimited } = vi.hoisted(function createRateLimitMock() {
  return { isRateLimited: vi.fn<() => Promise<boolean>>() };
});

vi.mock("../../../lib/rate-limit", function mockRateLimit() {
  return { isRateLimited };
});
vi.mock("next/server", function mockServer() {
  return {
    connection() {
      return Promise.resolve();
    },
  };
});

function createStroke(order = 1) {
  return createSharedStroke(
    {
      color: "#111111",
      id: 1,
      opacity: 1,
      pen: "pen",
      points: [
        [10.04, 20, 0.5],
        [15.5, 18.2, 0.5],
      ],
      size: 4,
    },
    order,
  );
}

function createSaveRequest(body: string, origin = "https://striedinger.co") {
  return new Request("https://striedinger.co/canvas-strokes.json", {
    body,
    headers: { host: "striedinger.co", origin },
    method: "POST",
  });
}

function createRedisStream() {
  const entries: Array<{ readonly id: string; readonly fields: readonly unknown[] }> = [];
  function run(command: readonly unknown[]): unknown {
    if (command[0] === "XADD") {
      const id = `${entries.length + 1}-0`;
      entries.push({ fields: command.slice(6), id });
      return id;
    }
    const start = String(command[2]);
    const firstIndex = start === "-" ? 0 : Number(start.slice(1).replace("-0", ""));
    return entries
      .slice(firstIndex, firstIndex + Number(command[5]))
      .map(function formatEntry(entry) {
        return [entry.id, entry.fields];
      });
  }
  return function respond(url: unknown, init?: { readonly body?: unknown }) {
    if (url === "/canvas-strokes.json") return POST(createSaveRequest(String(init?.body)));
    if (url !== "https://redis.example/pipeline") {
      return Promise.reject(new TypeError("fetch failed"));
    }
    const commands: unknown = JSON.parse(String(init?.body));
    if (!Array.isArray(commands)) throw new TypeError("Expected commands");
    return Promise.resolve(
      Response.json(
        commands.map(function runCommand(command: unknown) {
          return { result: Array.isArray(command) ? run(command) : null };
        }),
      ),
    );
  };
}

describe("shared canvas", function describeSharedCanvas() {
  beforeEach(function useRedisStream() {
    isRateLimited.mockResolvedValue(false);
    vi.stubEnv("KV_REST_API_URL", "https://archived-redis.example");
    vi.stubEnv("KV_REST_API_TOKEN", "archived-token");
    vi.stubEnv("UPSTASH_KV_REST_API_URL", "https://redis.example");
    vi.stubEnv("UPSTASH_KV_REST_API_TOKEN", "token");
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(createRedisStream()));
  });

  afterEach(function restoreEnvironment() {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("keeps stroke geometry through the wire format", function keepsGeometry() {
    const stroke = createStroke();
    const operations = parseOperations(JSON.parse(JSON.stringify([{ stroke, type: "add" }])));
    expect(operations).toStrictEqual([{ stroke, type: "add" }]);
    expect(decodePoints(stroke.points)).toStrictEqual([
      [10, 20, 0.5],
      [15.5, 18.2, 0.5],
    ]);
  });

  it("rejects malformed strokes from peers", function rejectsMalformedStrokes() {
    const stroke = createStroke();
    const invalidStrokes = [
      { ...stroke, color: "url(https://example.com)" },
      { ...stroke, id: "not-an-id" },
      { ...stroke, points: [10_000_000, 0] },
      { ...stroke, points: [1, 2, 3] },
      { ...stroke, size: 5_000 },
      { ...stroke, tool: "constructor" },
    ];
    expect(
      parseOperations(
        invalidStrokes.map(function createOperation(invalidStroke: unknown) {
          return { stroke: invalidStroke, type: "add" };
        }),
      ),
    ).toStrictEqual([]);
  });

  it("loads every saved stroke except the undone ones", async function loadsSavedStrokes() {
    const strokes = Array.from({ length: 260 }, function createNumberedStroke(_, index) {
      return createStroke(index);
    });
    const operations = strokes.map<CanvasOperation>(function createAddition(stroke: SharedStroke) {
      return { stroke, type: "add" };
    });
    const undoneStroke = itemAt(strokes, 0);
    operations.push({ id: undoneStroke.id, type: "remove" });
    const batches = Array.from({ length: 14 }, function createBatch(_, index) {
      return operations.slice(index * 20, index * 20 + 20);
    });
    await Promise.all(
      batches.map(function saveBatch(batch: readonly CanvasOperation[]) {
        return saveCanvasOperations(batch);
      }),
    );

    const snapshot = await loadCanvasSnapshot();
    expect(snapshot?.operations).toHaveLength(260);
    expect(snapshot?.operations).toContainEqual({ id: undoneStroke.id, type: "remove" });
    expect(snapshot?.operations).not.toContainEqual({ stroke: undoneStroke, type: "add" });
  });

  it("stores strokes from a fast clock with a current order", async function limitsOrder() {
    const stroke = createStroke(Date.now() + 86_400_000);
    vi.useFakeTimers({ toFake: ["Date"] });
    await saveCanvasOperations([{ stroke, type: "add" }]);
    const snapshot = await loadCanvasSnapshot();
    expect(snapshot?.operations).toStrictEqual([
      { stroke: { ...stroke, order: Date.now() }, type: "add" },
    ]);
  });

  it("reports a failed save so the stroke is retried", async function reportsFailedSave() {
    const operations: CanvasOperation[] = [{ stroke: createStroke(), type: "add" }];
    await expect(saveCanvasOperations(operations)).resolves.toBe(true);
    isRateLimited.mockResolvedValue(true);
    await expect(saveCanvasOperations(operations)).resolves.toBe(false);
  });

  it("does not store strokes sent by other sites", async function rejectsOtherSites() {
    const body = JSON.stringify([{ stroke: createStroke(), type: "add" }]);
    const response = await POST(createSaveRequest(body, "https://example.com"));
    expect(response.status).toBe(403);
    const snapshot = await loadCanvasSnapshot();
    expect(snapshot?.operations).toStrictEqual([]);
  });

  it("retries a stroke until it is saved", async function retriesSaving() {
    vi.useFakeTimers();
    const statuses: boolean[] = [];
    const save = vi
      .fn<(operations: readonly CanvasOperation[]) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    const saver = new OperationSaver({
      onStatusChange(isDelayed) {
        statuses.push(isDelayed);
      },
      save,
    });
    const operation: CanvasOperation = { stroke: createStroke(), type: "add" };
    saver.add(operation);
    await vi.runAllTimersAsync();
    expect(save.mock.calls).toStrictEqual([[[operation]], [[operation]]]);
    expect(statuses).toStrictEqual([true, false]);
  });
});
