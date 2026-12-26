// Public API phía server của module projects.
import "server-only";

export { MAX_PROJECTS_PER_SPACE, createProject, deleteProject, getProject, listAllProjects, listProjects, updateProject } from "./services/server/projects";
