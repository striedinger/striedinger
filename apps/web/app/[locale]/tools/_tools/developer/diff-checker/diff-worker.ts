import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { computeDiff } from "./diff-run";

self.addEventListener("message", createWorkerHandler(computeDiff));
