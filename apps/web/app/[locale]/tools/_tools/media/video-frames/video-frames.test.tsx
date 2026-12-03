import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { VideoInfo } from "../shared/read-video-info";
import type { VideoFramesMessageKey } from "./video-frames-messages";

import { VideoFrames } from "./video-frames";

const { downloadBlob } = vi.hoisted(function createDownload() {
  return { downloadBlob: vi.fn<(blob: Blob, name: string) => void>() };
});

vi.mock("../../../../../../lib/download-blob", function mockDownload() {
  return { downloadBlob };
});

vi.mock("../shared/read-video-info", function mockVideoInfo() {
  return { readVideoInfo: readSampleVideoInfo };
});

function readSampleVideoInfo(): Promise<VideoInfo> {
  return Promise.resolve({
    audioChannels: null,
    audioCodec: null,
    audioSampleRate: null,
    bitrate: null,
    container: "mp4",
    displayHeight: 720,
    displayWidth: 1280,
    duration: 60,
    frameRate: 30,
    mimeType: "video/mp4",
    rotation: 0,
    videoCodec: "avc1",
  });
}

class FakeWorker {
  static created: FakeWorker[] = [];
  readonly listeners = new Set<EventListener>();
  readonly terminate = vi.fn<() => void>();

  constructor() {
    FakeWorker.created.push(this);
  }

  addEventListener(_type: string, listener: EventListener) {
    this.listeners.add(listener);
  }

  removeEventListener(_type: string, listener: EventListener) {
    this.listeners.delete(listener);
  }

  postMessage() {}
}

const messages = new Proxy(
  {},
  {
    get(_target, key) {
      return String(key);
    },
  },
) as ToolMessages<VideoFramesMessageKey>;

function renderFrames(mode: "hidden" | "visible") {
  return (
    <Activity mode={mode}>
      <VideoFrames messages={messages} />
    </Activity>
  );
}

async function openVideo() {
  const view = render(renderFrames("visible"));
  const input = view.container.querySelector<HTMLInputElement>("input[type=file]");
  if (!input) throw new Error("The file input is missing.");
  fireEvent.change(input, { target: { files: [new File(["video"], "clip.mp4")] } });
  await screen.findByRole("button", { name: "Save Grid" });
  return view;
}

describe("VideoFrames", function () {
  let revokeObjectURL: MockInstance<typeof URL.revokeObjectURL>;

  beforeEach(function stubBrowser() {
    FakeWorker.created = [];
    downloadBlob.mockReset();
    vi.stubGlobal("Worker", FakeWorker);
    let created = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(function createUrl() {
      created += 1;
      return `blob:video-${created}`;
    });
    revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(function revokeUrl() {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(function load() {});
  });

  afterEach(function restoreBrowser() {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("stops an export on Cancel without leaving it waiting on the worker", async function () {
    await openVideo();
    fireEvent.click(screen.getByRole("button", { name: "Save Grid" }));
    const [worker] = FakeWorker.created;
    expect(worker?.listeners.size).toBeGreaterThan(0);

    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(worker?.terminate).toHaveBeenCalledOnce();
    expect(worker?.listeners.size).toBe(0);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("plays the video again from a live object URL after the page is hidden and shown", async function () {
    const view = await openVideo();
    const video = screen.getByLabelText<HTMLVideoElement>("Video preview");
    expect(video.src).toBe("blob:video-1");

    view.rerender(renderFrames("hidden"));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:video-1");
    view.rerender(renderFrames("visible"));

    expect(screen.getByLabelText<HTMLVideoElement>("Video preview").src).toBe("blob:video-2");
  });
});
