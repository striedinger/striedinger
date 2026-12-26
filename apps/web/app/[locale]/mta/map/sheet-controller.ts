import { triggerHapticFeedback } from "../../../../lib/haptics";
import { chooseDetent, stepSpring, stretchPast, type SpringState } from "./sheet-physics";

interface SheetElements<ElementType extends HTMLElement> {
  readonly sheet: ElementType;
  readonly scroller: ElementType;
  readonly controls: ElementType | null;
}

interface SheetEvents {
  readonly onExpandedChange: (isExpanded: boolean) => void;
  readonly onDismiss: () => void;
  readonly onHidden: () => void;
}

interface SheetTouch {
  readonly startX: number;
  readonly startY: number;
  readonly startPosition: number;
  readonly mode: "undecided" | "sheet" | "scroll";
}

interface TouchSample {
  readonly y: number;
  readonly time: number;
}

const sidePanelQuery = "(min-width: 40rem)";
const peekPixels = 150;
const halfShare = 0.46;
const decidingPixels = 6;
const sampleMilliseconds = 120;
const longestFrameSeconds = 1 / 20;

export interface SheetController {
  readonly open: () => void;
  readonly close: () => void;
  readonly toggle: () => void;
  readonly destroy: () => void;
}

export function createSheetController<ElementType extends HTMLElement>(
  { sheet, scroller, controls }: SheetElements<Readonly<ElementType>>,
  { onExpandedChange, onDismiss, onHidden }: SheetEvents,
): SheetController {
  const sideQuery = window.matchMedia(sidePanelQuery);
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let state: SpringState = { position: 0, velocity: 0 };
  let level: "hidden" | "peek" | "half" | "full" = "hidden";
  let touch: SheetTouch | null = null;
  let samples: TouchSample[] = [];
  let frameId = 0;
  let previousTime = 0;

  function readHeights() {
    if (sideQuery.matches) {
      const width = sheet.offsetWidth;
      return { hidden: 0, peek: width, half: width, full: width };
    }
    return {
      hidden: 0,
      peek: peekPixels,
      half: Math.round(window.innerHeight * halfShare),
      full: sheet.offsetHeight,
    };
  }

  let heights = readHeights();
  let restingOffset = 0;

  function render() {
    const hiddenPixels = heights.full - state.position;
    if (sideQuery.matches) {
      sheet.style.transform = `translate3d(${-hiddenPixels}px, 0, 0)`;
      if (controls) controls.style.transform = "";
      return;
    }
    sheet.style.transform = `translate3d(0, ${hiddenPixels}px, 0)`;
    if (!controls) return;
    const lift = Math.max(0, Math.min(state.position, heights.half) - restingOffset);
    controls.style.transform = `translate3d(0, ${-lift}px, 0)`;
  }

  function finish() {
    state = { position: heights[level], velocity: 0 };
    render();
    if (level === "hidden") onHidden();
  }

  function animate(time: number) {
    const seconds = Math.min(longestFrameSeconds, Math.max(0, (time - previousTime) / 1_000));
    previousTime = time;
    const target = heights[level];
    state = stepSpring(state, target, seconds);
    if (Math.abs(state.position - target) < 0.4 && Math.abs(state.velocity) < 12) {
      finish();
      return;
    }
    render();
    frameId = requestAnimationFrame(animate);
  }

  function settle(nextLevel: typeof level) {
    cancelAnimationFrame(frameId);
    level = nextLevel;
    onExpandedChange(level === "full");
    if (motionQuery.matches) {
      finish();
      return;
    }
    previousTime = performance.now();
    frameId = requestAnimationFrame(animate);
  }

  function measure() {
    heights = readHeights();
    const attribution = controls?.nextElementSibling;
    restingOffset = attribution instanceof HTMLElement ? attribution.offsetHeight : 0;
  }

  function handleResize() {
    measure();
    if (touch) return;
    cancelAnimationFrame(frameId);
    finish();
  }

  function startTouch<EventType extends TouchEvent>(event: Readonly<EventType>) {
    const [finger] = event.touches;
    if (!finger || event.touches.length > 1 || sideQuery.matches || level === "hidden") {
      touch = null;
      return;
    }
    cancelAnimationFrame(frameId);
    touch = {
      startX: finger.clientX,
      startY: finger.clientY,
      startPosition: state.position,
      mode: Math.abs(state.position - heights[level]) > 2 ? "sheet" : "undecided",
    };
    samples = [{ y: finger.clientY, time: event.timeStamp }];
  }

  function decideMode(deltaX: number, deltaY: number, target: EventTarget | null) {
    if (Math.abs(deltaX) > Math.abs(deltaY)) return "scroll";
    const isInContent = target instanceof Node && scroller.contains(target);
    if (!isInContent || level !== "full") return "sheet";
    return deltaY > 0 && scroller.scrollTop <= 0 ? "sheet" : "scroll";
  }

  function moveTouch<EventType extends TouchEvent>(event: Readonly<EventType>) {
    const [finger] = event.touches;
    if (!touch || !finger) return;
    const deltaX = finger.clientX - touch.startX;
    const deltaY = finger.clientY - touch.startY;
    if (touch.mode === "undecided") {
      if (Math.hypot(deltaX, deltaY) < decidingPixels) return;
      touch = {
        ...touch,
        startY: touch.startY + Math.sign(deltaY) * decidingPixels,
        mode: decideMode(deltaX, deltaY, event.target),
      };
    }
    if (touch.mode !== "sheet") return;
    if (event.cancelable) event.preventDefault();
    samples = [
      ...samples.filter(function isRecent(sample) {
        return event.timeStamp - sample.time <= sampleMilliseconds;
      }),
      { y: finger.clientY, time: event.timeStamp },
    ];
    const position = touch.startPosition + touch.startY - finger.clientY;
    state = { position: Math.max(0, stretchPast(position, heights.full)), velocity: 0 };
    render();
  }

  function readTouchVelocity(time: number): number {
    const recentSamples = samples.filter(function isRecent(sample) {
      return time - sample.time <= sampleMilliseconds;
    });
    const first = recentSamples.at(0);
    const last = recentSamples.at(-1);
    if (!first || !last || last.time <= first.time) return 0;
    return ((first.y - last.y) / (last.time - first.time)) * 1_000;
  }

  function endTouch<EventType extends TouchEvent>(event: Readonly<EventType>) {
    if (!touch) return;
    const { mode } = touch;
    touch = null;
    if (mode !== "sheet") return;
    state = { ...state, velocity: readTouchVelocity(event.timeStamp) };
    const target = chooseDetent(
      [heights.hidden, heights.peek, heights.half, heights.full],
      state.position,
      state.velocity,
    );
    const nextLevel =
      (["hidden", "peek", "half", "full"] as const).find(function isTarget(name) {
        return heights[name] === target;
      }) ?? "half";
    if (nextLevel !== level) triggerHapticFeedback();
    settle(nextLevel);
    if (nextLevel === "hidden") onDismiss();
  }

  function expandForContent() {
    if (!sideQuery.matches && level !== "full" && level !== "hidden") settle("full");
  }

  function handleWheel<EventType extends WheelEvent>(event: Readonly<EventType>) {
    if (event.deltaY > 0) expandForContent();
  }

  function handleFocus<EventType extends FocusEvent>(event: Readonly<EventType>) {
    const { target } = event;
    if (target instanceof Element && scroller.contains(target) && target.matches(":focus-visible"))
      expandForContent();
  }

  measure();
  render();
  sheet.addEventListener("touchstart", startTouch, { passive: true });
  sheet.addEventListener("touchmove", moveTouch, { passive: false });
  sheet.addEventListener("touchend", endTouch);
  sheet.addEventListener("touchcancel", endTouch);
  sheet.addEventListener("focusin", handleFocus);
  scroller.addEventListener("wheel", handleWheel, { passive: true });
  window.addEventListener("resize", handleResize);

  return {
    open: function open() {
      scroller.scrollTo({ top: 0, behavior: "instant" });
      settle("half");
    },
    close: function close() {
      if (level !== "hidden") settle("hidden");
    },
    toggle: function toggle() {
      settle(level === "full" ? "half" : "full");
    },
    destroy: function destroy() {
      cancelAnimationFrame(frameId);
      if (controls) controls.style.transform = "";
      sheet.removeEventListener("touchstart", startTouch);
      sheet.removeEventListener("touchmove", moveTouch);
      sheet.removeEventListener("touchend", endTouch);
      sheet.removeEventListener("touchcancel", endTouch);
      sheet.removeEventListener("focusin", handleFocus);
      scroller.removeEventListener("wheel", handleWheel);
      window.removeEventListener("resize", handleResize);
    },
  };
}
