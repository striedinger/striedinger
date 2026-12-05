"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { createImageFileItems, type ImageFileItem } from "./batch-export";
import { useSourceImage } from "./use-source-image";

/** A list of images to process alike, with the selected one decoded for its preview. */
export function useImageBatch() {
  const [items, setItems] = useState<ImageFileItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const image = useSourceImage();
  const selectedItem =
    items.find(function isSelected(item) {
      return item.id === selectedId;
    }) ?? items[0];

  const openSelectedFile = useEffectEvent(function openFile(file: File) {
    void image.open(file);
  });

  useEffect(
    function openSelectedImage() {
      if (selectedItem) openSelectedFile(selectedItem.file);
    },
    [selectedItem],
  );

  function add(files: readonly File[]) {
    const added = createImageFileItems(items.length, files);
    if (added.length > 0) setItems([...items, ...added]);
  }

  function remove(id: string) {
    const remaining = items.filter(function keepItem(item) {
      return item.id !== id;
    });
    setItems(remaining);
    if (remaining.length === 0) image.clear();
  }

  function clear() {
    setItems([]);
    setSelectedId(undefined);
    image.clear();
  }

  return {
    add,
    clear,
    hasError: image.hasError,
    items,
    remove,
    select: setSelectedId,
    selectedItem,
    source: image.source,
  };
}
