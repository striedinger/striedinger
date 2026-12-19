import type { Metadata } from "next";
import type * as React from "react";

import type { GridlockLabels } from "./types";

import { JsonLd } from "../../../components/json-ld";
import { createPageMetadata, createWebApplicationStructuredData } from "../../../lib/seo";
import { getGridlockTranslator } from "../../../messages/gridlock/get-translator";
import { getRequestLocale } from "../../get-request-locale";
import { GridlockGame } from "./gridlock-game";

const descriptionKey =
  "Race go-karts through a cartoon Midtown Manhattan with pizza slices, homing pigeons, and sewer gators. Join one shared online world or race solo." as const;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const translate = await getGridlockTranslator(locale);

  return createPageMetadata({
    title: translate("Gridlock Grand Prix"),
    description: translate(descriptionKey),
    locale,
    path: "/gridlock",
  });
}

export default async function GridlockPage(): Promise<React.JSX.Element> {
  const locale = await getRequestLocale();
  const translate = await getGridlockTranslator(locale);
  const labels: GridlockLabels = {
    acceleration: translate("Acceleration"),
    brake: translate("Brake"),
    chooseRacer: translate("Choose your racer"),
    connecting: translate("Finding racers…"),
    didNotFinish: translate("Did not finish"),
    drift: translate("Drift"),
    handling: translate("Handling"),
    item: translate("Item"),
    items: {
      pizza: translate("Pizza slice"),
      hubcap: translate("Hubcap"),
      pigeon: translate("Homing pigeon"),
      espresso: translate("Espresso"),
      triple: translate("Triple espresso"),
      taxi: translate("Golden taxi"),
      blackout: translate("Blackout"),
      gator: translate("Sewer gator"),
    },
    keyboardHelp: translate(
      "Arrow keys or WASD to drive, Space to drift, E to use an item, C to look back. Gamepads work too.",
    ),
    lap: translate("Lap {lap}/{count}"),
    leave: translate("Leave race"),
    loading: translate("Building Midtown…"),
    mainMenu: translate("Main menu"),
    messages: {
      go: translate("Go!"),
      lap: translate("Next lap!"),
      "final-lap": translate("Final lap!"),
      "wrong-way": translate("Wrong way!"),
      gator: translate("Gator attack!"),
      finish: translate("Finish!"),
      blackout: translate("Blackout!"),
      trick: translate("Nice trick!"),
    },
    name: translate("Your name"),
    namePlaceholder: translate("Racer"),
    nextRace: translate("Next race in {seconds}s"),
    noItem: translate("No item"),
    offline: translate("Offline, racing locally"),
    online: translate("{count} online"),
    pause: translate("Pause"),
    paused: translate("Paused"),
    position: translate("Position"),
    raceAgain: translate("Race again"),
    raceTime: translate("Race time"),
    results: translate("Results"),
    resume: translate("Resume"),
    solo: translate("Solo Grand Prix"),
    soloHint: translate("Three laps against seven rivals"),
    sound: translate("Sound"),
    speed: translate("Speed"),
    tagline: translate("Kart racing through cartoon Midtown Manhattan"),
    tilt: translate("Tilt to steer"),
    title: translate("Gridlock Grand Prix"),
    touchHelp: translate(
      "Drag anywhere on the left to steer. Hold Drift to slide and charge a boost. Tap Item to use it.",
    ),
    unsupported: translate("This device can't run the 3D renderer."),
    waiting: translate("Free drive until the next race"),
    weight: translate("Weight"),
    world: translate("Race the world"),
    worldHint: translate("Join everyone online in one shared race"),
    you: translate("You"),
  };
  const structuredData = createWebApplicationStructuredData({
    name: labels.title,
    description: translate(descriptionKey),
    applicationCategory: "GameApplication",
    browserRequirements: "Requires JavaScript and WebGL",
    featureList: [
      labels.world,
      labels.solo,
      translate(
        "Online play connects you directly to other players. Only your name, racer, and kart position are shared.",
      ),
    ],
    locale,
    path: "/gridlock",
  });

  return (
    <>
      <h1 className="sr-only">{labels.title}</h1>
      <JsonLd value={structuredData} />
      <GridlockGame labels={labels} />
    </>
  );
}
