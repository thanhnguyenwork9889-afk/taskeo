// Public API phía server của module gmail. Client không import file này.
import "server-only";

export { getUnreadMailCount } from "./services/server/gmail-unread";
