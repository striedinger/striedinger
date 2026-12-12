import { createWorkerHandler } from "../../../../../../lib/tools/worker-protocol";
import { profileTable } from "./profile-table";

self.addEventListener("message", createWorkerHandler(profileTable));
