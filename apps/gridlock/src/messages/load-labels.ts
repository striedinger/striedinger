import { createTranslator, type Locale } from "@workspace/i18n";

import type { GridlockLabels } from "../components/types";

import { loadGridlockMessages } from "./load-messages";

export async function loadLabels(locale: Locale): Promise<GridlockLabels> {
  const translate = createTranslator(await loadGridlockMessages(locale));
  return {
    acceleration: translate("Acceleration"),
    brake: translate("Brake"),
    chooseRacer: translate("Choose your racer"),
    connecting: translate("Finding drivers…"),
    drift: translate("Drift"),
    drive: translate("Drive into Midtown"),
    gas: translate("Gas"),
    driveHint: translate(
      "Everyone online shares one city. Grab the apple boxes on any street and let it fly.",
    ),
    handling: translate("Handling"),
    hits: translate("Hits"),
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
    leave: translate("Leave Midtown"),
    loading: translate("Building Midtown…"),
    messages: {
      go: translate("Go!"),
      gator: translate("Gator attack!"),
      blackout: translate("Blackout!"),
      trick: translate("Nice trick!"),
      wreck: translate("Wrecked!"),
      hit: translate("Direct hit!"),
    },
    name: translate("Your name"),
    namePlaceholder: translate("Racer"),
    noItem: translate("No item"),
    offline: translate("Offline, driving locally"),
    online: translate("{count} online"),
    pause: translate("Pause"),
    paused: translate("Paused"),
    resume: translate("Resume"),
    sound: translate("Sound"),
    speed: translate("Speed"),
    tagline: translate("Kart chaos all over cartoon Midtown Manhattan"),
    tilt: translate("Tilt to steer"),
    title: translate("Gridlock Grand Prix"),
    topDrivers: translate("Top drivers"),
    touchHelp: translate(
      "Drag anywhere on the left to steer. Hold Gas to drive, Drift to slide and charge a boost. Tap Item to use it.",
    ),
    unsupported: translate("This device can't run the 3D renderer."),
    weight: translate("Weight"),
    you: translate("You"),
  };
}
