import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { processTypeScript } from "./process-typescript";

self.addEventListener("message", createWorkerHandler(processTypeScript));
