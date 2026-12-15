// Public API phía server của module projects. Client không import file này.
import "server-only";

export { MAX_PROJECTS_PER_SPACE, createProject, deleteProject, getProject, listAllProjects, listProjects, updateProject } from "./services/server/projects";
