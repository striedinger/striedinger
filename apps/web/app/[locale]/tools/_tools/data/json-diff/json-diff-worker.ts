import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { processJsonDiff } from "./process-json-diff";

self.addEventListener("message", createWorkerHandler(processJsonDiff));
