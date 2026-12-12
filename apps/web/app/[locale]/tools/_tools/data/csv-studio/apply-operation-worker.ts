import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { applyTableOperationRequest } from "./table-operations";

self.addEventListener("message", createWorkerHandler(applyTableOperationRequest));
