"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/shared/components/ui/modal";
import { SpaceStylePicker, type SpaceStyle } from "@/shared/components/ui/space-style-picker";
import { DEFAULT_SPACE_ICON, PRIORITIES, PRIORITY_LABEL, SPACE_PALETTE } from "@/shared/constants/labels";
import { useKeepForm } from "@/shared/hooks/use-keep-form";
import { usePending } from "@/shared/hooks/use-pending";
import type { DocKind, Priority, Project, Space } from "@/shared/types/types";
import { DUE_YEAR_MAX, DUE_YEAR_MIN } from "@/shared/utils/dates";
import { SPACE_DESCRIPTION_MAX, SPACE_NAME_MAX } from "@/shared/schemas/validation";
import {
  type WorkspaceActionResult,
  type WorkspaceActions,
  useWorkspace,
  useWorkspaceActions,
  useWorkspaceCapabilities,
  actionErrorPlacement,
} from "@/modules/workspace";
import { control, cx, field, primaryButton } from "@/shared/components/ui/styles";
import { createdHref, createPlanFor, type CreateFormValues, type CreatePlan } from "../services/create-plan";
import { DriveAttachDocDialog, DriveCreateDocDialog, DocKindField } from "@/modules/docs";

import { NoSpacesNotice } from "@/shared/components/layout/no-spaces-notice";
import { useUI, useViewer, type CreateRequest } from "@/shared/components/layout/ui-context";

/** Các loại tạo qua form store; "attach" có hộp thoại riêng, không qua form này. */
type StoreRequest = Exclude<CreateRequest, { kind: "attach" }>;
type StoreKind = StoreRequest["kind"];

const TITLES: Record<StoreKind, string> = {
  task: "Tạo công việc mới",
  space: "Tạo không gian mới",
  project: "Tạo dự án mới",
  doc: "Tạo tài liệu mới",
};

const NOTES: Record<StoreKind, string> = {
  task: "Chế độ demo: công việc được lưu trên trình duyệt này.",
  space: "Chế độ demo: không tạo thư mục Google Drive. Khi đã kết nối Drive, thư mục được tạo cùng không gian.",
  project: "Chế độ demo: không tạo thư mục Google Drive. Khi đã kết nối Drive, dự án có thư mục con trong thư mục không gian.",
  doc: "Chế độ demo: chưa tạo tệp trên Google Drive.",
};

/** Vì sao cần không gian, hiện thay form khi chưa có không gian nào. */
const NO_SPACES_NOTES: Record<Exclude<StoreKind, "space">, string> = {
  task: "Công việc luôn thuộc về một không gian. Hãy tạo không gian trước, rồi quay lại tạo công việc.",
  project: "Dự án luôn nằm trong một không gian. Hãy tạo không gian trước, rồi quay lại tạo dự án.",
  doc: "Tài liệu luôn nằm trong một không gian. Hãy tạo không gian trước, rồi quay lại tạo tài liệu.",
};

/** Màu mặc định giống `createSpace` khi không truyền màu, để ô chọn hiện đúng màu sẽ được lưu. */
function defaultSpaceStyle(spaceCount: number): SpaceStyle {
  return { color: SPACE_PALETTE[spaceCount % SPACE_PALETTE.length].color, icon: DEFAULT_SPACE_ICON };
}

type ActionPlan = Exclude<CreatePlan, { kind: "error" }>;

/** Gọi đúng thao tác của provider (demo: store; configured: API) cho mô tả `plan`. */
function runPlan(actions: WorkspaceActions, plan: ActionPlan): Promise<WorkspaceActionResult<{ id: string }>> {
  if (plan.kind === "space") return actions.createSpace(plan.input);
  if (plan.kind === "project") return actions.createProject(plan.spaceId, plan.name);
  if (plan.kind === "doc") return actions.createDemoFile(plan.input);
  return actions.createTask(plan.input);
}

/** State của form; dự án được yêu cầu quyết định luôn không gian, để form hiện đúng nơi sẽ lưu. */
function useCreateForm(request: StoreRequest, spaces: Space[], projects: Project[]) {
  const requestedProject = "projectId" in request ? projects.find((p) => p.id === request.projectId) : undefined;
  const [title, setTitle] = useState("");
  const [spaceId, setSpaceId] = useState(requestedProject?.spaceId || ("spaceId" in request && request.spaceId) || spaces[0]?.id || "");
  const [projectId, setProjectId] = useState(requestedProject?.id ?? "");
  const [docKind, setDocKind] = useState<DocKind>((request.kind === "doc" && request.docKind) || "doc");
  const [description, setDescription] = useState("");
  const [style, setStyle] = useState<SpaceStyle>(() => defaultSpaceStyle(spaces.length));
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const values: CreateFormValues = { title, spaceId, projectId, docKind, description, style, dueDate, priority };
  const changeSpace = (id: string) => {
    setSpaceId(id);
    setProjectId("");
  };
  return { values, setTitle, changeSpace, setProjectId, setDocKind, setDescription, setStyle, setDueDate, setPriority };
}

interface CreateDialogProps {
  request: CreateRequest;
  onClose: () => void;
}

interface StoreCreateDialogProps {
  request: StoreRequest;
  onClose: () => void;
}

/**
 * Tài liệu: demo → form store; configured → `DriveCreateDocDialog` (tạo file Drive thật, T017).
 * Gắn file: demo → không hiện gì (demo dùng `AttachDriveDialog` trong features); configured → `DriveAttachDocDialog` (T018).
 * `useViewer()` có thể suspend mà `AppShell` render hộp thoại ngoài <Suspense>, nên hai nhánh này tự bọc.
 */
export function CreateDialog({ request, onClose }: CreateDialogProps) {
  if (request.kind === "doc") {
    return (
      <Suspense fallback={null}>
        <DocCreateBranch request={request} onClose={onClose} />
      </Suspense>
    );
  }
  if (request.kind === "attach") {
    return (
      <Suspense fallback={null}>
        <AttachBranch request={request} onClose={onClose} />
      </Suspense>
    );
  }
  return <StoreCreateDialog request={request} onClose={onClose} />;
}

function DocCreateBranch({ request, onClose }: { request: Extract<CreateRequest, { kind: "doc" }>; onClose: () => void }) {
  const { isDemo } = useViewer();
  if (isDemo) return <StoreCreateDialog request={request} onClose={onClose} />;
  return <DriveCreateDocDialog request={request} onClose={onClose} />;
}

function AttachBranch({ request, onClose }: { request: Extract<CreateRequest, { kind: "attach" }>; onClose: () => void }) {
  const { isDemo } = useViewer();
  if (isDemo) return null;
  return <DriveAttachDocDialog request={request} onClose={onClose} />;
}

type Pending = ReturnType<typeof usePending>;

interface CreateError {
  field: "name" | "form";
  message: string;
}

/** Gửi form tạo mới: trạng thái đang gửi, lỗi hiện tại chỗ, và điều hướng khi xong (xem `StoreCreateForm`). */
function useCreateSubmit(kind: StoreKind, values: CreateFormValues, { pending, run }: Pending, onClose: () => void) {
  const workspace = useWorkspace();
  const actions = useWorkspaceActions();
  const { notify } = useUI();
  const router = useRouter();
  const [error, setError] = useState<CreateError | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const plan = createPlanFor(kind, values, workspace);
    if (plan.kind === "error") {
      setError({ field: plan.field, message: plan.message });
      return;
    }
    void run(async (active) => {
      setError(null);
      const result = await runPlan(actions, plan);
      if (!active()) return;
      if (!result.ok) {
        const field = actionErrorPlacement(result);
        if (field) setError({ field, message: result.message });
        return;
      }
      notify("Đã tạo mới.");
      onClose();
      const href = createdHref(kind, result.data.id);
      if (href) router.push(href);
    });
  };

  const clearNameError = () => setError((current) => (current?.field === "name" ? null : current));

  return { submit, error, clearNameError };
}

/**
 * Chưa có không gian nào thì chỉ loại "space" có form; loại khác hiện lời mời tạo không gian (T133).
 * Hai trạng thái chung một `Modal`: không gian xuất hiện khi đang mở thì vẫn trả focus đúng nút mở.
 */
function StoreCreateDialog({ request, onClose }: StoreCreateDialogProps) {
  const { spaces } = useWorkspace();
  const submission = usePending();
  const formShown = useKeepForm(request.kind === "space" || spaces.length > 0);
  return (
    <Modal title={TITLES[request.kind]} onClose={onClose} dismissible={!submission.pending}>
      {request.kind === "space" || formShown ? (
        <StoreCreateForm request={request} submission={submission} onClose={onClose} />
      ) : (
        <NoSpacesNotice description={NO_SPACES_NOTES[request.kind]} onClose={onClose} />
      )}
    </Modal>
  );
}

interface StoreCreateFormProps extends StoreCreateDialogProps {
  /** Trạng thái gửi, giữ ở hộp thoại vì `Modal` cần biết để khoá đóng. */
  submission: Pending;
}

/**
 * Form tạo qua `useWorkspaceActions()` (mọi loại; tài liệu chỉ ở chế độ demo). Chờ kết quả: chỉ đóng
 * và điều hướng khi thành công. Lỗi API thì provider đã `notify`, form giữ nguyên; tại chỗ chỉ hiện
 * 409 trùng tên (dưới ô Tên), lỗi trước khi gửi (`actionErrorPlacement`) và lỗi của `createPlanFor`
 * (tên trống / trùng dưới ô Tên). Sửa ô Tên hoặc đổi không gian thì lỗi của ô đó tắt. Đang gửi thì Hủy / Esc /
 * bấm ra ngoài không đóng được; kết quả về sau khi đã unmount không đóng / điều hướng / notify.
 */
function StoreCreateForm({ request, submission, onClose }: StoreCreateFormProps) {
  const { spaces, projects } = useWorkspace();
  // Ghi chú "Chế độ demo: …" chỉ đúng khi đang ghi vào store trình duyệt (demo).
  const { demoFiles: isDemoStore } = useWorkspaceCapabilities();
  const form = useCreateForm(request, spaces, projects);
  const { values } = form;
  const { pending } = submission;
  const { submit, error, clearNameError } = useCreateSubmit(request.kind, values, submission, onClose);

  const changeTitle = (title: string) => {
    form.setTitle(title);
    clearNameError();
  };
  // Trùng tên chỉ tính trong một không gian: đổi không gian thì lỗi cũ không còn đúng.
  const changeSpace = (id: string) => {
    form.changeSpace(id);
    clearNameError();
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <TitleField kind={request.kind} value={values.title} onChange={changeTitle} error={error?.field === "name" ? error.message : undefined} />
      <KindFields kind={request.kind} form={form} spaces={spaces} projects={projects} onSpaceChange={changeSpace} />
      {isDemoStore && <p className="text-xs leading-5 text-muted">{NOTES[request.kind]}</p>}
      {error?.field === "form" && (
        <p role="alert" className="text-sm text-red-700">
          {error.message}
        </p>
      )}
      <DialogActions onCancel={onClose} pending={pending} />
    </form>
  );
}

interface KindFieldsProps {
  kind: StoreKind;
  form: ReturnType<typeof useCreateForm>;
  spaces: Space[];
  projects: Project[];
  onSpaceChange: (id: string) => void;
}

/** Các ô riêng của từng loại, dưới ô Tên. */
function KindFields({ kind, form, spaces, projects, onSpaceChange }: KindFieldsProps) {
  const { values } = form;
  return (
    <>
      {kind === "space" && (
        <SpaceFields description={values.description} onDescriptionChange={form.setDescription} style={values.style} onStyleChange={form.setStyle} />
      )}
      {kind === "doc" && <DocKindField value={values.docKind} onChange={form.setDocKind} />}
      {kind !== "space" && (
        <PlacementFields
          spaces={spaces}
          projects={projects.filter((p) => p.spaceId === values.spaceId)}
          spaceId={values.spaceId}
          projectId={values.projectId}
          showProjectPicker={kind === "task" || kind === "doc"}
          onSpaceChange={onSpaceChange}
          onProjectChange={form.setProjectId}
        />
      )}
      {kind === "task" && (
        <TaskFields dueDate={values.dueDate} onDueDateChange={form.setDueDate} priority={values.priority} onPriorityChange={form.setPriority} />
      )}
    </>
  );
}

interface TitleFieldProps {
  kind: StoreKind;
  value: string;
  onChange: (value: string) => void;
  /** Lỗi gắn vào ô Tên (tên trống, trùng tên). */
  error?: string;
}

function TitleField({ kind, value, onChange, error }: TitleFieldProps) {
  return (
    <div>
      <label className="block text-sm font-medium">
        Tên
        <input
          required
          maxLength={SPACE_NAME_MAX}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={kind === "space" ? "Ví dụ: Dự án cá nhân" : "Bạn đang lên kế hoạch gì?"}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "create-title-error" : undefined}
          className={cx(field, "mt-2")}
        />
      </label>
      {error && (
        <p id="create-title-error" role="alert" className="mt-1.5 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

interface SpaceFieldsProps {
  description: string;
  onDescriptionChange: (value: string) => void;
  style: SpaceStyle;
  onStyleChange: (next: SpaceStyle) => void;
}

function SpaceFields({ description, onDescriptionChange, style, onStyleChange }: SpaceFieldsProps) {
  return (
    <>
      <label className="block text-sm font-medium">
        Mô tả <span className="font-normal text-muted">(không bắt buộc)</span>
        <textarea
          rows={3}
          maxLength={SPACE_DESCRIPTION_MAX}
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
          placeholder="Không gian này dùng để làm gì?"
          className={cx(field, "mt-2 py-2 leading-6")}
        />
      </label>
      <SpaceStylePicker color={style.color} icon={style.icon} onChange={onStyleChange} />
    </>
  );
}

interface TaskFieldsProps {
  dueDate: string;
  onDueDateChange: (value: string) => void;
  priority: Priority;
  onPriorityChange: (value: Priority) => void;
}

/** Hạn chót (không bắt buộc) và ưu tiên của công việc mới. Ngày gõ dở / ngoài khoảng năm: trình duyệt chặn gửi form. */
function TaskFields({ dueDate, onDueDateChange, priority, onPriorityChange }: TaskFieldsProps) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="block text-sm font-medium">
        Hạn chót
        <input
          type="date"
          min={`${DUE_YEAR_MIN}-01-01`}
          max={`${DUE_YEAR_MAX}-12-31`}
          value={dueDate}
          onChange={(event) => onDueDateChange(event.target.value)}
          className={cx(field, "mt-2")}
        />
      </label>
      <label className="block text-sm font-medium">
        Ưu tiên
        <select value={priority} onChange={(event) => onPriorityChange(event.target.value as Priority)} className={cx(field, "mt-2")}>
          {PRIORITIES.map((item) => (
            <option key={item} value={item}>
              {PRIORITY_LABEL[item]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

interface PlacementFieldsProps {
  spaces: Space[];
  projects: Project[];
  spaceId: string;
  projectId: string;
  showProjectPicker: boolean;
  onSpaceChange: (id: string) => void;
  onProjectChange: (id: string) => void;
}

function PlacementFields({ spaces, projects, spaceId, projectId, showProjectPicker, onSpaceChange, onProjectChange }: PlacementFieldsProps) {
  return (
    <>
      <label className="block text-sm font-medium">
        Không gian
        <select value={spaceId} onChange={(event) => onSpaceChange(event.target.value)} className={cx(field, "mt-2")}>
          {spaces.map((space) => (
            <option key={space.id} value={space.id}>
              {space.name}
            </option>
          ))}
        </select>
      </label>
      {showProjectPicker && (
        <label className="block text-sm font-medium">
          Dự án
          <select value={projectId} onChange={(event) => onProjectChange(event.target.value)} className={cx(field, "mt-2")}>
            <option value="">Không gắn dự án</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

function DialogActions({ onCancel, pending }: { onCancel: () => void; pending: boolean }) {
  return (
    <div className="flex justify-end gap-3">
      <button type="button" onClick={onCancel} disabled={pending} className={cx(control, "border border-[#E5E3ED] px-4 text-sm disabled:opacity-40")}>
        Hủy
      </button>
      <button type="submit" disabled={pending} aria-busy={pending} className={cx(primaryButton, "disabled:cursor-wait disabled:opacity-60")}>
        {pending ? "Đang tạo…" : "Tạo mới"}
      </button>
    </div>
  );
}
