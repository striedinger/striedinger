import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { convertData } from "./convert-data";

self.addEventListener("message", createWorkerHandler(convertData));
