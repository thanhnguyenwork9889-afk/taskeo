// Trần số bản ghi dùng chung giữa các module (vd. liệt kê file Drive phải đọc đủ không gian, dự án).

/** Số không gian tối đa của một người dùng: `createSpace` chặn ở đây, `listSpaces` cắt ở đây. */
export const MAX_SPACES = 200;
/** Số dự án tối đa trong một không gian: `createProject` chặn ở đây, `listProjects` cắt ở đây. */
export const MAX_PROJECTS_PER_SPACE = 200;
