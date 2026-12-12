import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { transformJson } from "./transform-json";

self.addEventListener("message", createWorkerHandler(transformJson));
