import type { ImageMetadata } from "./read-image-metadata";

import { toJsonSafe } from "./describe-metadata";

/** Everything known about one image as a plain object for copying as JSON. */
export function createMetadataJson(file: File, metadata: ImageMetadata) {
  return toJsonSafe({
    file: { name: file.name, size: file.size, type: file.type || metadata.header.container },
    image: {
      width: metadata.width,
      height: metadata.height,
      format: metadata.header.container,
      bitsPerChannel: metadata.header.bitsPerChannel,
      colorModel: metadata.header.colorModel,
    },
    location: metadata.summary.location,
    ...metadata.segments,
  });
}
