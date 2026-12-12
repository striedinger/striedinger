"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PanZoomState } from "../batch-shared/pan-zoom-math";
import type { ImageViewerMessageKey } from "./image-viewer-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getDateTimeFormat, getNumberFormat } from "../../../../../../lib/intl-cache";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { ImageCollectionHeader } from "../batch-shared/image-collection-header";
import { isEditableTarget } from "../batch-shared/is-editable-target";
import { PanZoomViewport } from "../batch-shared/pan-zoom-viewport";
import { useImageCollection } from "../batch-shared/use-image-collection";
import { ViewerFilmstrip } from "./viewer-filmstrip";
import {
  getOrientationTransform,
  getOrientedSize,
  rotateOrientation,
  stepIndex,
  uprightOrientation,
  type ViewerOrientation,
} from "./viewer-orientation";
import { ViewerShortcuts } from "./viewer-shortcuts";
import { ViewerToolbar } from "./viewer-toolbar";

const maxFiles = 500;

interface ImageViewerProps {
  readonly locale: string;
  readonly messages: ToolMessages<ImageViewerMessageKey>;
}

export function ImageViewer({ locale, messages }: ImageViewerProps): React.JSX.Element {
  const collection = useImageCollection({ maxFiles });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [orientation, setOrientation] = useState<ViewerOrientation>(uprightOrientation);
  const [view, setView] = useState<PanZoomState>({ scale: 1, x: 0, y: 0 });
  const [showsInfo, setShowsInfo] = useState(false);
  const [showsShortcuts, setShowsShortcuts] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { images } = collection;
  const index = Math.min(currentIndex, Math.max(0, images.length - 1));
  const image = images[index];
  const oriented = image
    ? getOrientedSize(image.width, image.height, orientation)
    : { width: 0, height: 0 };

  function showImage(nextIndex: number) {
    setCurrentIndex(nextIndex);
    setOrientation(uprightOrientation);
  }

  function step(delta: -1 | 1) {
    if (images.length > 1) showImage(stepIndex(index, delta, images.length));
  }

  function rotate(direction: -1 | 1) {
    setOrientation(function turn(current) {
      return rotateOrientation(current, direction);
    });
  }

  function flip(axis: "horizontal" | "vertical") {
    setOrientation(function mirror(current) {
      return axis === "horizontal"
        ? { ...current, flipHorizontal: !current.flipHorizontal }
        : { ...current, flipVertical: !current.flipVertical };
    });
  }

  function toggleFullScreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void containerRef.current?.requestFullscreen().catch(function ignoreRefusal() {});
  }

  useEffect(function trackFullScreen() {
    function updateFullScreen() {
      setIsFullScreen(document.fullscreenElement === containerRef.current);
    }
    document.addEventListener("fullscreenchange", updateFullScreen);
    return function stopTracking() {
      document.removeEventListener("fullscreenchange", updateFullScreen);
    };
  }, []);

  const handleShortcut = useEffectEvent(function handleShortcut<EventType extends KeyboardEvent>(
    event: Readonly<EventType>,
  ) {
    if (!image || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableTarget(event.target)) return;
    switch (event.key) {
      case "ArrowLeft":
        step(-1);
        break;
      case "ArrowRight":
      case " ":
        step(1);
        break;
      case "Home":
        showImage(0);
        break;
      case "End":
        showImage(images.length - 1);
        break;
      case "r":
        rotate(1);
        break;
      case "R":
        rotate(-1);
        break;
      case "h":
        flip("horizontal");
        break;
      case "v":
        flip("vertical");
        break;
      case "f":
        toggleFullScreen();
        break;
      case "i":
        setShowsInfo(!showsInfo);
        break;
      case "?":
        setShowsShortcuts(!showsShortcuts);
        break;
      default:
        return;
    }
    event.preventDefault();
  });

  useEffect(function listenToShortcuts() {
    window.addEventListener("keydown", handleShortcut);
    return function stopListening() {
      window.removeEventListener("keydown", handleShortcut);
    };
  }, []);

  const noticeLabels = {
    rejected: messages["Files that could not be read: {count}"],
    skipped: messages["Files over the limit of {max} that were skipped: {count}"],
  };

  if (!image) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          multiple
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Open Images"],
            description:
              messages[
                "Zoom, pan, rotate, and flip through photos with the keyboard, swipes, or the filmstrip."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: collection.isLoading ? messages["Processing…"] : messages["Open images to view"],
          }}
          onFiles={function openFiles(files) {
            void collection.add(files);
          }}
        />
        <CollectionNoticeText
          labels={noticeLabels}
          maxFiles={maxFiles}
          notice={collection.notice}
        />
      </>
    );
  }

  const dateFormat = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const megapixelFormat = getNumberFormat(locale, { maximumFractionDigits: 1 });

  return (
    <div className="flex flex-col gap-4">
      <ImageCollectionHeader
        allowFolder
        folderLabel={messages["Open Folder"]}
        labels={{
          add: messages["Add More"],
          clear: messages.Clear,
          drop: messages["Drop files to add them"],
          summary: collection.isLoading
            ? formatMessage(messages["Adding {count}…"], { count: collection.pendingCount })
            : formatMessage(messages["Images: {count}"], { count: images.length }),
        }}
        onClear={function clearImages() {
          showImage(0);
          collection.clear();
        }}
        onFiles={function addFiles(files) {
          void collection.add(files);
        }}
      />
      <CollectionNoticeText labels={noticeLabels} maxFiles={maxFiles} notice={collection.notice} />
      <div
        ref={containerRef}
        className={cn(
          "flex flex-col gap-3",
          isFullScreen && "bg-black p-3 pb-safe-min-3.5 scheme-dark",
        )}
      >
        <PanZoomViewport
          key={image.id}
          className={cn(
            "rounded-ios-xl bg-black",
            isFullScreen ? "min-h-0 flex-1" : "h-[min(70vh,44rem)]",
          )}
          content={oriented}
          label={image.file.name}
          state={view}
          onStateChange={setView}
          canSwipe
          onSwipe={step}
          zoomKeys
          controls={{
            labels: {
              actualSize: messages["Actual size"],
              fill: messages.Fill,
              fit: messages.Fit,
              zoomIn: messages["Zoom in"],
              zoomOut: messages["Zoom out"],
            },
          }}
        >
          <picture className="contents">
            <img
              src={image.url}
              alt={image.file.name}
              draggable={false}
              decoding="async"
              className={cn(
                "absolute max-w-none",
                view.scale >= 4 && "[image-rendering:pixelated]",
              )}
              style={{
                height: image.height,
                left: (oriented.width - image.width) / 2,
                top: (oriented.height - image.height) / 2,
                transform: getOrientationTransform(orientation),
                width: image.width,
              }}
            />
          </picture>
        </PanZoomViewport>
        <ViewerToolbar
          counter={`${index + 1} / ${images.length}`}
          isFullScreen={isFullScreen}
          showsInfo={showsInfo}
          showsShortcuts={showsShortcuts}
          labels={{
            enterFullScreen: messages["Full Screen"],
            exitFullScreen: messages["Exit Full Screen"],
            flipHorizontal: messages["Flip horizontally"],
            flipVertical: messages["Flip vertically"],
            info: messages.Info,
            next: messages.Next,
            previous: messages.Previous,
            rotateLeft: messages["Rotate left"],
            rotateRight: messages["Rotate right"],
            shortcuts: messages["Keyboard Shortcuts"],
          }}
          onStep={step}
          onRotate={rotate}
          onFlip={flip}
          onToggleFullScreen={toggleFullScreen}
          onToggleInfo={function toggleInfo() {
            setShowsInfo(!showsInfo);
          }}
          onToggleShortcuts={function toggleShortcuts() {
            setShowsShortcuts(!showsShortcuts);
          }}
        />
        {images.length > 1 ? (
          <ViewerFilmstrip
            images={images}
            currentIndex={index}
            label={messages.Filmstrip}
            onSelect={showImage}
          />
        ) : null}
      </div>
      {showsInfo ? (
        <IosListSection className="px-0" header={messages.Info}>
          <IosValueRow label={messages.Name} value={image.file.name} />
          <IosValueRow
            label={messages["Pixel dimensions"]}
            value={`${image.width} × ${image.height}`}
          />
          <IosValueRow
            label={messages.Megapixels}
            value={megapixelFormat.format((image.width * image.height) / 1_000_000)}
          />
          <IosValueRow label={messages.Size} value={formatBytes(image.file.size)} />
          <IosValueRow label={messages.Type} value={image.file.type || "—"} />
          <IosValueRow
            label={messages.Modified}
            value={dateFormat.format(image.file.lastModified)}
          />
        </IosListSection>
      ) : null}
      {showsShortcuts ? (
        <ViewerShortcuts
          heading={messages["Keyboard Shortcuts"]}
          shortcuts={[
            { action: messages["Previous or next image"], keys: "← →" },
            { action: messages["First or last image"], keys: "Home End" },
            { action: messages["Zoom in or out"], keys: "+ −" },
            { action: messages["Fit to screen"], keys: "0" },
            { action: messages["Actual size"], keys: "1" },
            { action: messages["Rotate right or left"], keys: "R ⇧R" },
            { action: messages["Flip horizontally"], keys: "H" },
            { action: messages["Flip vertically"], keys: "V" },
            { action: messages["Full Screen"], keys: "F" },
            { action: messages.Info, keys: "I" },
            { action: messages["Keyboard Shortcuts"], keys: "?" },
          ]}
        />
      ) : null}
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Drag to pan, pinch or scroll to zoom, and swipe to change images."]}
      </Text>
    </div>
  );
}
