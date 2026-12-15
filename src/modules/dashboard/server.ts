// Public API phía server của module dashboard. Client không import file này.
import "server-only";

export { listActivities } from "./services/server/activities";
