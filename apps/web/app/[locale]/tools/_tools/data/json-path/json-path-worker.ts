import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { queryJson } from "./query-json";

self.addEventListener("message", createWorkerHandler(queryJson));
