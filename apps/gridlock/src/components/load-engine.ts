export async function loadEngine() {
  const [{ GridlockEngine }, { loadCityMap }] = await Promise.all([
    import("../engine/game-engine"),
    import("../map/city-map"),
  ]);
  const map = await loadCityMap(new URL("../map/midtown.bin", import.meta.url).href);
  return { GridlockEngine, map };
}
