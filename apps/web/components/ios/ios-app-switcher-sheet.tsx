"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { Drawer } from "@base-ui/react/drawer";
import { AirdropIcon } from "@workspace/icons/airdrop-icon";
import { ChartLineIcon } from "@workspace/icons/chart-line-icon";
import { ChevronLeftIcon } from "@workspace/icons/chevron-left-icon";
import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { GaugeIcon } from "@workspace/icons/gauge-icon";
import { HouseFillIcon } from "@workspace/icons/house-fill-icon";
import { MusicNoteIcon } from "@workspace/icons/music-note-icon";
import { NoteTextIcon } from "@workspace/icons/note-text-icon";
import { NumberGridIcon } from "@workspace/icons/number-grid-icon";
import { PodcastIcon } from "@workspace/icons/podcast-icon";
import { SquareGridIcon } from "@workspace/icons/square-grid-icon";
import { TramIcon } from "@workspace/icons/tram-icon";
import { Suspense, useRef, useState } from "react";

import type { ToolCategoryId } from "../../lib/tools/tool-catalog-types";
import type { IosAppSwitcherLabels } from "./ios-app-switcher-context";

import { getCategoryTools, toolCatalog } from "../../lib/tools/tool-catalog";
import { getToolHref, toolCategoryIds } from "../../lib/tools/tool-catalog-types";
import { toolCategoryAppearances } from "../../lib/tools/tool-categories";
import { getToolDirectoryPromise } from "../../lib/tools/tool-directory-client";
import { useOpenAfterMount } from "../use-open-after-mount";
import { IosAppIcon } from "./ios-app-icon";
import { IosAppSwitcherToolList } from "./ios-app-switcher-tool-list";
import { IosBarButton } from "./ios-bar-button";
import { IosErrorBoundary } from "./ios-error-boundary";
import { IosIntentPrefetchLink } from "./ios-intent-prefetch-link";
import { useIosPortalContainer } from "./ios-portal-container";
import { IosSearchField } from "./ios-search-field";
import { IosSkeleton } from "./ios-skeleton";

interface IosAppSwitcherSheetProps {
  readonly currentHref: string;
  readonly labels: IosAppSwitcherLabels;
  readonly onOpenChange: (open: boolean) => void;
  readonly open: boolean;
}

interface SwitcherDestination {
  readonly background: string;
  readonly href: string;
  readonly icon: ReactNode;
  readonly label:
    | "allTools"
    | "home"
    | "listening"
    | "notes"
    | "podcasts"
    | "stocks"
    | "sudoku"
    | "trains"
    | null;
  readonly name?: string;
}

const apps: readonly SwitcherDestination[] = [
  {
    background: "bg-linear-to-b from-[#ffd95a] to-[#ffb300]",
    href: "/notes",
    icon: <NoteTextIcon />,
    label: "notes",
  },
  {
    background: "bg-linear-to-b from-[#d57cff] to-[#8b2be2]",
    href: "/podcasts",
    icon: <PodcastIcon />,
    label: "podcasts",
  },
  {
    background: "bg-linear-to-b from-[#5ab8ff] to-[#0a6cff]",
    href: "/drop",
    icon: <AirdropIcon />,
    label: null,
    name: "Drop",
  },
  {
    background: "bg-linear-to-b from-[#8a8aff] to-[#4f46e5]",
    href: "/sudoku",
    icon: <NumberGridIcon />,
    label: "sudoku",
  },
  {
    background: "bg-linear-to-b from-[#ffb340] to-[#ff5e1a]",
    href: "/gridlock",
    icon: <GaugeIcon />,
    label: null,
    name: "Gridlock",
  },
  {
    background: "bg-linear-to-b from-[#2f68e0] to-[#0039a6]",
    href: "/mta",
    icon: <TramIcon />,
    label: "trains",
  },
  {
    background: "bg-linear-to-b from-[#3a3a3c] to-[#000000]",
    href: "/stocks",
    icon: <ChartLineIcon />,
    label: "stocks",
  },
  {
    background: "bg-linear-to-b from-[#1ed760] to-[#169c46]",
    href: "/listening",
    icon: <MusicNoteIcon />,
    label: "listening",
  },
];

const allTools: SwitcherDestination = {
  background: "bg-[#8e8e93]",
  href: "/tools",
  icon: <SquareGridIcon />,
  label: "allTools",
};

const home: SwitcherDestination = {
  background: "bg-[#007aff]",
  href: "/",
  icon: <HouseFillIcon />,
  label: "home",
};

const rowClassName =
  "relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-14.25 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator";

const rowLinkClassName =
  "flex min-h-11 items-center gap-4 py-1.75 pr-4 pl-4 text-ios-body text-ios-label outline-none select-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed aria-current:font-semibold";

const sectionHeaderClassName =
  "px-4 pb-2 text-ios-title3 font-bold tracking-[-0.45px] text-ios-label";

export function IosAppSwitcherSheet({
  currentHref,
  labels,
  onOpenChange,
  open,
}: IosAppSwitcherSheetProps): React.JSX.Element {
  const portalContainer = useIosPortalContainer();
  const isOpen = useOpenAfterMount(open);
  const [category, setCategory] = useState<ToolCategoryId | null>(null);
  const [query, setQuery] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);
  const directoryPromise = getToolDirectoryPromise(labels.locale);
  const isSearching = query.trim().length > 0;
  const currentTool = toolCatalog.find(function isCurrentTool(entry) {
    return getToolHref(entry) === currentHref;
  });

  function showCategory(nextCategory: ToolCategoryId | null) {
    setCategory(nextCategory);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }

  function getName<DestinationType extends SwitcherDestination>(
    destination: Readonly<DestinationType>,
  ) {
    return destination.label ? labels[destination.label] : (destination.name ?? "");
  }

  function close() {
    onOpenChange(false);
  }

  function renderToolList() {
    return (
      <IosErrorBoundary resetKey={`${category ?? ""}:${query}`}>
        <Suspense fallback={<IosSkeleton className="h-96 w-full rounded-ios-2xl" />}>
          <IosAppSwitcherToolList
            category={category}
            currentHref={currentHref}
            directoryPromise={directoryPromise}
            labels={labels}
            query={query}
            onNavigate={close}
          />
        </Suspense>
      </IosErrorBoundary>
    );
  }

  function renderCategoryRow(categoryId: ToolCategoryId) {
    const appearance = toolCategoryAppearances[categoryId];
    const isCurrent =
      currentTool !== undefined &&
      (currentTool.category === categoryId || (currentTool.alsoIn?.includes(categoryId) ?? false));
    return (
      <li key={categoryId} className={rowClassName}>
        <button
          type="button"
          className={`${rowLinkClassName} w-full text-left`}
          aria-current={isCurrent || undefined}
          onClick={function openCategory() {
            showCategory(categoryId);
          }}
        >
          <IosAppIcon size="settings" backgroundClassName={appearance.background}>
            {appearance.icon}
          </IosAppIcon>
          <span className="min-w-0 flex-1 truncate">{labels.categories[categoryId]}</span>
          <span className="shrink-0 text-ios-secondary-label tabular-nums">
            {getCategoryTools(categoryId).length}
          </span>
          <ChevronRightIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-ios-tertiary-label"
            strokeWidth={3}
          />
        </button>
      </li>
    );
  }

  function renderRow<DestinationType extends SwitcherDestination>(
    destination: Readonly<DestinationType>,
  ) {
    return (
      <li key={destination.href} className={rowClassName}>
        <IosIntentPrefetchLink
          href={destination.href}
          aria-current={destination.href === currentHref ? "page" : undefined}
          className={rowLinkClassName}
          onClick={close}
        >
          <IosAppIcon size="settings" backgroundClassName={destination.background}>
            {destination.icon}
          </IosAppIcon>
          <span className="min-w-0 flex-1 truncate">{getName(destination)}</span>
          <ChevronRightIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-ios-tertiary-label"
            strokeWidth={3}
          />
        </IosIntentPrefetchLink>
      </li>
    );
  }

  return (
    <Drawer.Root
      open={isOpen}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={function scrollToTopOnceClosed(nextOpen) {
        if (!nextOpen && contentRef.current) contentRef.current.scrollTop = 0;
      }}
    >
      <Drawer.Portal container={portalContainer} keepMounted>
        <Drawer.Backdrop className="fixed inset-0 z-50 bg-black opacity-[calc(0.25*(1-var(--drawer-swipe-progress)))] transition-opacity duration-450 ease-ios data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0 motion-reduce:transition-none" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center px-2 pb-safe-min-2">
          <Drawer.Popup className="flex max-h-[calc(100dvh-env(safe-area-inset-top)-24px)] w-full max-w-xl [transform:translateY(var(--drawer-swipe-movement-y))] flex-col overflow-hidden rounded-ios-sheet bg-ios-secondary-background text-ios-label shadow-[0_10px_50px_rgb(0_0_0/0.22),inset_0_0.5px_0_0.5px_var(--ios-glass-edge)] transition-transform duration-450 ease-ios outline-none data-ending-style:[transform:translateY(calc(100%+env(safe-area-inset-bottom)+8px))] data-starting-style:[transform:translateY(calc(100%+env(safe-area-inset-bottom)+8px))] data-swiping:select-none motion-reduce:transition-none">
            <div
              aria-hidden="true"
              className="mx-auto mt-1.5 h-1.25 w-9 shrink-0 rounded-full bg-ios-tertiary-label"
            />
            <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4 pt-1 pb-1">
              <span />
              <Drawer.Title className="text-ios-body font-semibold">
                {labels.navigation}
              </Drawer.Title>
              <Drawer.Close
                render={<IosBarButton aria-label={labels.close} className="justify-self-end" />}
              >
                <CloseIcon strokeWidth={2.4} />
              </Drawer.Close>
            </div>
            <Drawer.Content
              ref={contentRef}
              className="flex flex-col gap-6 overflow-y-auto overscroll-contain px-4 pt-3 pb-5"
            >
              <IosSearchField
                aria-label={labels.searchTools}
                placeholder={labels.searchTools}
                cancelLabel={labels.cancelSearch}
                clearLabel={labels.clearSearch}
                value={query}
                onValueChange={setQuery}
              />
              <nav aria-label={labels.navigation} className="flex flex-col gap-6">
                {isSearching ? (
                  <section aria-label={labels.searchTools}>{renderToolList()}</section>
                ) : category ? (
                  <section
                    key={category}
                    aria-labelledby="ios-app-switcher-category"
                    className="flex animate-in flex-col gap-2 duration-300 ease-ios fade-in slide-in-from-right-8 motion-reduce:animate-none"
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="-ml-1.5 flex h-9 items-center gap-0.5 rounded-full pr-2 pl-1 text-ios-body text-ios-tint outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-50 [&_svg]:size-5"
                        onClick={function showAllCategories() {
                          showCategory(null);
                        }}
                      >
                        <ChevronLeftIcon aria-hidden="true" strokeWidth={2.6} />
                        {labels.tools}
                      </button>
                    </div>
                    <h2 id="ios-app-switcher-category" className={sectionHeaderClassName}>
                      {labels.categories[category]}
                    </h2>
                    {renderToolList()}
                  </section>
                ) : (
                  <>
                    <section aria-labelledby="ios-app-switcher-apps">
                      <h2 id="ios-app-switcher-apps" className={sectionHeaderClassName}>
                        {labels.apps}
                      </h2>
                      <ul className="m-0 grid list-none grid-cols-4 gap-x-2 gap-y-4 rounded-ios-2xl bg-ios-tertiary-background px-2 py-4 sm:grid-cols-6">
                        {apps.map(function renderApp<AppType extends SwitcherDestination>(
                          app: Readonly<AppType>,
                        ) {
                          const isCurrent = app.href === currentHref;
                          return (
                            <li key={app.href} className="flex justify-center">
                              <IosIntentPrefetchLink
                                href={app.href}
                                aria-current={isCurrent ? "page" : undefined}
                                className="group flex w-full flex-col items-center gap-1.5 rounded-ios-lg outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/60"
                                onClick={close}
                              >
                                <span className="transition-transform duration-150 group-active:scale-[0.9] motion-reduce:transition-none">
                                  <IosAppIcon size="home" backgroundClassName={app.background}>
                                    {app.icon}
                                  </IosAppIcon>
                                </span>
                                <span className="max-w-full truncate text-ios-caption1 tracking-[0] text-ios-label group-aria-current:font-semibold">
                                  {getName(app)}
                                </span>
                              </IosIntentPrefetchLink>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                    <section
                      aria-labelledby="ios-app-switcher-tools"
                      className="animate-in duration-300 ease-ios fade-in motion-reduce:animate-none"
                    >
                      <h2 id="ios-app-switcher-tools" className={sectionHeaderClassName}>
                        {labels.tools}
                      </h2>
                      <ul className="m-0 list-none overflow-hidden rounded-ios-2xl bg-ios-tertiary-background p-0">
                        {renderRow(allTools)}
                        {toolCategoryIds.map(function mapRenderCategoryRow(entryValue) {
                          return renderCategoryRow(entryValue);
                        })}
                      </ul>
                    </section>
                    <ul className="m-0 list-none overflow-hidden rounded-ios-2xl bg-ios-tertiary-background p-0">
                      {renderRow(home)}
                    </ul>
                  </>
                )}
              </nav>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
