import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { runDetection } from "./redact-text";

self.addEventListener("message", createWorkerHandler(runDetection));
