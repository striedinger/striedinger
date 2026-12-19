"use client";
import type * as React from "react";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { GridlockEngine } from "./engine/game-engine";
import type { GameMode, HudState } from "./engine/hud-state";
import type { GridlockLabels } from "./types";

import { initialHudState } from "./engine/hud-state";
import { GridlockMenu } from "./gridlock-menu";
import { readSettings, saveSettings, type GridlockSettings } from "./gridlock-settings";
import { PauseMenu } from "./pause-menu";
import { RaceHud } from "./race-hud";
import { ResultsPanel } from "./results-panel";
import { TouchControls } from "./touch-controls";
import { useCoarsePointer } from "./use-coarse-pointer";

interface GridlockGameProps {
  readonly labels: GridlockLabels;
}

interface OrientationPermission {
  readonly requestPermission: () => Promise<unknown>;
}

function hasOrientationPermission(value: unknown): value is OrientationPermission {
  return (
    typeof value === "function" &&
    "requestPermission" in value &&
    typeof value.requestPermission === "function"
  );
}

async function requestTiltPermission(): Promise<boolean> {
  const orientation: unknown = window.DeviceOrientationEvent;
  if (orientation === undefined) return false;
  if (!hasOrientationPermission(orientation)) return true;
  try {
    return (await orientation.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

function subscribeToNothing() {
  return function unsubscribe() {};
}

function getLoadingHud(): HudState {
  return initialHudState;
}

export function GridlockGame({ labels }: GridlockGameProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<GridlockEngine<HTMLCanvasElement> | null>(null);
  const [failed, setFailed] = useState(false);
  const [settings, setSettings] = useState(readSettings);
  const [paused, setPaused] = useState(false);
  const coarse = useCoarsePointer();
  const hud = useSyncExternalStore(
    engine?.subscribe ?? subscribeToNothing,
    engine?.getSnapshot ?? getLoadingHud,
    getLoadingHud,
  );
  const inRace = engine !== null && hud.phase !== "menu";

  useEffect(function loadEngine(): (() => void) | undefined {
    const canvas = canvasRef.current;
    if (canvas === null) return undefined;
    let disposed = false;
    let created: GridlockEngine<HTMLCanvasElement> | null = null;
    let observer: ResizeObserver | null = null;
    function resize() {
      if (canvas === null) return;
      const bounds = canvas.getBoundingClientRect();
      created?.resize(bounds.width, bounds.height);
    }
    async function createEngine() {
      const { GridlockEngine: Engine } = await import("./engine/game-engine");
      if (disposed || canvas === null) return;
      const stored = readSettings();
      try {
        created = new Engine(canvas, {
          racerIndex: stored.racerIndex,
          name: stored.name,
          quality: window.matchMedia("(pointer: coarse)").matches ? "medium" : "high",
        });
      } catch {
        setFailed(true);
        return;
      }
      created.setMuted(stored.muted);
      created.input.setTilt(stored.tilt);
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
      resize();
      setEngine(created);
    }
    createEngine().catch(function reportFailure() {
      if (!disposed) setFailed(true);
    });
    return function disposeEngine() {
      disposed = true;
      observer?.disconnect();
      created?.dispose();
    };
  }, []);

  useEffect(
    function listenForPauseKey(): (() => void) | undefined {
      if (engine === null || !inRace) return undefined;
      const activeEngine = engine;
      function togglePause<EventType extends KeyboardEvent>(event: Readonly<EventType>) {
        if (event.code !== "Escape" && event.code !== "KeyP") return;
        setPaused(function nextPaused(current) {
          activeEngine.setPaused(!current);
          return !current;
        });
      }
      window.addEventListener("keydown", togglePause);
      return function stopListening() {
        window.removeEventListener("keydown", togglePause);
      };
    },
    [engine, inRace],
  );

  function updateSettings(next: GridlockSettings) {
    setSettings(next);
    saveSettings(next);
  }

  function start(mode: GameMode) {
    if (engine === null) return;
    engine.setName(settings.name.trim().length > 0 ? settings.name : labels.namePlaceholder);
    engine.setRacer(settings.racerIndex);
    setPaused(false);
    engine.start(mode);
  }

  function setGamePaused(next: boolean) {
    setPaused(next);
    engine?.setPaused(next);
  }

  function leave() {
    setPaused(false);
    engine?.leave();
  }

  function toggleMute() {
    updateSettings({ ...settings, muted: !settings.muted });
    engine?.setMuted(!settings.muted);
  }

  async function toggleTilt() {
    const enabled = !settings.tilt && (await requestTiltPermission());
    updateSettings({ ...settings, tilt: enabled });
    engine?.input.setTilt(enabled);
  }

  function readClock() {
    return engine?.raceClock ?? null;
  }

  const help = coarse ? labels.touchHelp : labels.keyboardHelp;
  const showTouch =
    coarse &&
    !paused &&
    (hud.phase === "racing" || hud.phase === "countdown" || hud.phase === "spectating");

  return (
    <div className="relative size-full overflow-hidden bg-black">
      <canvas ref={canvasRef} className="absolute inset-0 block size-full touch-none" />
      {failed ? (
        <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-ios-body text-white">
          {labels.unsupported}
        </p>
      ) : null}
      {!failed && engine === null ? (
        <output className="absolute inset-0 flex items-center justify-center text-ios-title3 font-bold text-white italic">
          {labels.loading}
        </output>
      ) : null}
      {engine !== null && hud.phase === "menu" ? (
        <GridlockMenu
          help={help}
          labels={labels}
          muted={settings.muted}
          name={settings.name}
          onName={function changeName(name) {
            updateSettings({ ...settings, name: name.slice(0, 16) });
          }}
          onRacer={function changeRacer(racerIndex) {
            updateSettings({ ...settings, racerIndex });
          }}
          onStart={start}
          onToggleMute={toggleMute}
          onToggleTilt={
            coarse
              ? function changeTilt() {
                  void toggleTilt();
                }
              : null
          }
          racerIndex={settings.racerIndex}
          tilt={settings.tilt}
        />
      ) : null}
      {engine !== null && hud.phase === "loading" ? (
        <output className="absolute inset-0 flex items-center justify-center bg-black/30 text-ios-title3 font-bold text-white italic">
          {labels.connecting}
        </output>
      ) : null}
      {inRace && hud.phase !== "loading" ? (
        <RaceHud
          hud={hud}
          labels={labels}
          onPause={function pause() {
            setGamePaused(true);
          }}
          readClock={readClock}
        />
      ) : null}
      {engine !== null && showTouch ? (
        <TouchControls
          chargeTier={hud.chargeTier}
          labels={labels}
          onBrake={function brake(held) {
            engine.input.setTouchBrake(held);
          }}
          onDrift={function drift(held) {
            engine.input.setTouchDrift(held);
          }}
          onItem={function useItem() {
            engine.input.requestItem();
          }}
          onSteer={function steer(value) {
            engine.input.setTouchSteer(value);
          }}
          tilt={settings.tilt}
        />
      ) : null}
      {inRace && hud.phase === "results" && !paused ? (
        <ResultsPanel
          labels={labels}
          nextRaceSeconds={hud.mode === "world" ? hud.nextRaceSeconds : null}
          onLeave={leave}
          onRaceAgain={
            hud.mode === "solo"
              ? function raceAgain() {
                  start("solo");
                }
              : null
          }
          results={hud.results}
        />
      ) : null}
      {inRace && paused ? (
        <PauseMenu
          help={help}
          labels={labels}
          muted={settings.muted}
          onLeave={leave}
          onResume={function resume() {
            setGamePaused(false);
          }}
          onToggleMute={toggleMute}
        />
      ) : null}
    </div>
  );
}
