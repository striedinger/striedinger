import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { parseTableRequest } from "./parse-table-request";

self.addEventListener("message", createWorkerHandler(parseTableRequest));
