import type { Metadata } from "next";
import type * as React from "react";

import { getRequestLocale } from "../../../get-request-locale";
import { readSearchParameter } from "../podcast-route";
import { loadNewEpisodes } from "../podcasts-data";
import { createPodcastsMetadata } from "../podcasts-metadata";
import { PodcastsNewScreen } from "../podcasts-new-screen";

interface PodcastsNewPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata(): Promise<Metadata> {
  return createPodcastsMetadata({
    indexable: false,
    locale: await getRequestLocale(),
    path: "/podcasts/new",
  });
}

export default function PodcastsNewPage({ searchParams }: PodcastsNewPageProps): React.JSX.Element {
  const episodes = searchParams.then(function loadEpisodesForShows(
    parameters: Readonly<Record<string, string | readonly string[] | undefined>>,
  ) {
    return loadNewEpisodes(readSearchParameter(parameters["shows"]));
  });
  return <PodcastsNewScreen episodes={episodes} />;
}
