import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { findRowsMatchingPattern } from "./table-operations";

self.addEventListener("message", createWorkerHandler(findRowsMatchingPattern));
