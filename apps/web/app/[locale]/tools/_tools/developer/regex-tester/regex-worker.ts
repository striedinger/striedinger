import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { runRegex } from "./regex-run";

self.addEventListener("message", createWorkerHandler(runRegex));
