import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { generateMockData } from "./generate-mock-data";

self.addEventListener("message", createWorkerHandler(generateMockData));
