import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { processJsonSchema } from "./process-json-schema";

self.addEventListener("message", createWorkerHandler(processJsonSchema));
