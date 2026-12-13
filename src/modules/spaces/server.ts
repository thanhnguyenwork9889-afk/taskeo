// Public API phía server của module spaces. Client không import file này.
import "server-only";

export { deleteSpaceWithCalendarEvents } from "./services/server/space-calendar";
export { MAX_SPACES, createSpace, getSpace, listSpaces, updateSpace } from "./services/server/spaces";
