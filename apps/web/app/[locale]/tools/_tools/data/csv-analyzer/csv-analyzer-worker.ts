/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { profileTable } from "./profile-table";

serveWorkerRequests(profileTable);
