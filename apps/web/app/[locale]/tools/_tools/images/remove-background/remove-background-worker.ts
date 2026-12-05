/// <reference lib="webworker" />

import { serveImageRequests } from "../editing-kit/image-worker-protocol";
import { applyRemoveBackgroundRequest, type RemoveBackgroundRequest } from "./background-removal";

serveImageRequests<RemoveBackgroundRequest>(applyRemoveBackgroundRequest);
