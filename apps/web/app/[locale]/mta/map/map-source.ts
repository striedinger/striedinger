import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";

export function setSourceData<
  MapType extends MapLibreMap,
  DataType extends Parameters<GeoJSONSource["setData"]>[0],
>(map: Readonly<MapType>, sourceId: string, data: Readonly<DataType>): void {
  void map.getSource<GeoJSONSource>(sourceId)?.setData(data as DataType);
}
