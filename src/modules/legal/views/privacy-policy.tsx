// Chính sách bảo mật công khai (/privacy, T050). Server component thuần, prerender tĩnh: không đọc
// cookie, header, biến chế độ đăng nhập hay đồng hồ.
// Mỗi câu ở đây mô tả hành vi thật của code. Đổi scope (core/google/scopes.ts), dữ liệu lưu
// (prisma/schema.prisma), cách ngắt kết nối hay dịch vụ bên thứ ba thì phải sửa trang và ngày hiệu lực.
import { APP_NAME } from "@/core/app";
import { ContactLink, ExternalLink, InternalLink, List, Section } from "./legal-parts";

const EFFECTIVE_DATE = "2026-12-16";
const EFFECTIVE_DATE_LABEL = "16/12/2026";
const PERMISSIONS_URL = "https://myaccount.google.com/permissions";
const USER_DATA_POLICY_URL = "https://developers.google.com/terms/api-services-user-data-policy";

function EnglishSummary() {
  return (
    <section lang="en" className="mt-6 rounded-lg bg-brand-faint p-4">
      <h2 className="mb-2 text-base font-semibold">English summary</h2>
      <p>
        {APP_NAME} stores your Google name, email, avatar URL and account ID, encrypted Google tokens (AES-256-GCM),
        the data you create in the app, and identifiers linking it to Google (Drive folder and file IDs, attached file
        names, calendar event IDs), in a Neon database; the app is hosted on Vercel. <code>drive.file</code> is
        requested at sign-in through a checkbox that is ticked by default, or later when you connect Drive.{" "}
        <code>calendar.readonly</code> and <code>calendar.events</code> are requested only when you connect the calendar
        features. <code>gmail.labels</code> is requested only when you connect Gmail; the app reads only the number of unread
        messages in your inbox, never message subjects, senders or content. Google data is used only to provide the features you see. There are no ads and no analytics tools, and
        we do not sell your data. When the app handles an error it logs internal IDs, error names, codes and code
        locations, not the error message; errors the app does not catch may still be logged by the framework with their
        message, which can include content or account details. For unexpected server or browser errors, sign-in errors and
        background task errors, the app also sends an error report to Sentry, a third-party error monitoring service:
        error names and codes, code locations, context such as route patterns, the environment, the app version and the
        name and version of the Sentry SDK. The report is filtered to leave out error messages, emails, your name,
        tokens, headers, cookies and what you type.
        Browser reports go directly from your browser to Sentry, so Sentry sees the IP address and browser information
        of that connection and may keep them; from the IP address Sentry may derive an approximate location (city,
        country) and store it with the report. You can disconnect in the app or revoke access in your
        Google Account, and request deletion of your data by email at <ContactLink />.
      </p>
      <p className="mt-2">
        {APP_NAME}&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{" "}
        <ExternalLink href={USER_DATA_POLICY_URL}>Google API Services User Data Policy</ExternalLink>, including the
        Limited Use requirements.
      </p>
    </section>
  );
}

function CollectedData() {
  return (
    <Section title="1. Dữ liệu chúng tôi lưu">
      <List>
        <li>
          <strong>Tài khoản Google:</strong> tên, địa chỉ email, đường dẫn ảnh đại diện, mã tài khoản Google và danh
          sách quyền bạn đã cấp. Ảnh đại diện được trình duyệt tải trực tiếp từ Google.
        </li>
        <li>
          <strong>Phiên đăng nhập:</strong> một cookie phiên trong trình duyệt và bản ghi phiên tương ứng trong cơ sở
          dữ liệu; đăng xuất sẽ xoá phiên đó. Trong lúc đăng nhập còn có vài cookie bảo mật tạm thời.
        </li>
        <li>
          <strong>Token Google</strong> (access token, refresh token, ID token): được mã hoá bằng AES-256-GCM trước khi
          ghi vào cơ sở dữ liệu.
        </li>
        <li>
          <strong>Dữ liệu bạn tạo trong app:</strong> không gian, dự án, công việc (tiêu đề, mô tả, trạng thái, hạn
          chót…) và nhật ký hoạt động (mô tả thay đổi, có thể gồm tên dự án hoặc tên file).
        </li>
        <li>
          <strong>Liên kết với Google:</strong> mã thư mục Drive của không gian và dự án; mã, tên và loại của file
          Drive bạn gắn vào công việc; mã sự kiện lịch của công việc.
        </li>
      </List>
      <p>
        Các dữ liệu trên nằm trong cơ sở dữ liệu Neon. Ứng dụng chạy trên Vercel. Ứng dụng không gắn quảng cáo hay
        công cụ phân tích hành vi; app có dùng Sentry để theo dõi lỗi (xem mục 6).
      </p>
    </Section>
  );
}

function DriveAccess() {
  return (
    <Section title="2. Quyền Google Drive (drive.file)">
      <p>
        Quyền này chỉ cho phép {APP_NAME} làm việc với file do app tạo hoặc file bạn chọn mở bằng app. Ô “Kết nối
        Google Drive luôn” ở trang đăng nhập được tick sẵn; bỏ tick nếu bạn chưa muốn cấp quyền. {APP_NAME} dùng quyền
        này để:
      </p>
      <List>
        <li>Tạo thư mục “{APP_NAME}” và thư mục con cho từng không gian, dự án.</li>
        <li>
          Đổi tên thư mục khi bạn đổi tên không gian / dự án. Khi bạn xoá, thư mục được giữ lại và đổi tên thêm “(đã
          xoá khỏi {APP_NAME})”. Thư mục đang dùng mà nằm trong thùng rác có thể được app khôi phục.
        </li>
        <li>Tạo Google Docs, Sheets, Slides trống theo yêu cầu của bạn.</li>
        <li>
          Tạo lối tắt tới file bạn chọn gắn vào không gian / dự án. Khi bạn bỏ gắn, chỉ lối tắt bị chuyển vào thùng
          rác; file gốc giữ nguyên.
        </li>
        <li>
          Đọc thông tin file để hiển thị (tên, loại, thời điểm sửa, liên kết, thư mục chứa) và số dung lượng Google đã
          dùng. {APP_NAME} không tải hay đọc nội dung bên trong tài liệu.
        </li>
      </List>
      <p>
        Danh sách file và số dung lượng được lấy khi hiển thị, không lưu vào cơ sở dữ liệu. Phần được lưu là các mã,
        tên và loại file nêu ở mục 1.
      </p>
    </Section>
  );
}

function CalendarAccess() {
  return (
    <Section title="3. Quyền Google Calendar">
      <List>
        <li>
          <strong>calendar.readonly</strong> (khi bạn kết nối lịch): đọc sự kiện của lịch chính (tiêu đề, thời gian,
          địa điểm, trạng thái, màu) để hiển thị ở trang Tổng quan và trang Lịch. Sự kiện đọc được không lưu vào cơ sở
          dữ liệu.
        </li>
        <li>
          <strong>calendar.events</strong> (tuỳ chọn, khi bạn muốn đẩy hạn chót lên lịch): với công việc bạn bật đồng
          bộ, app tạo sự kiện cả ngày trên lịch chính gồm tiêu đề, ngày hạn chót và mã công việc; cập nhật khi bạn đổi
          tiêu đề hoặc hạn chót; xoá khi bạn tắt đồng bộ, bỏ hạn chót, xoá công việc hoặc xoá không gian. Nếu Google
          lỗi, sự kiện có thể còn lại trên lịch. App chỉ lưu mã sự kiện.
        </li>
      </List>
    </Section>
  );
}

function GmailAccess() {
  return (
    <Section title="4. Quyền Gmail">
      <List>
        <li>
          <strong>gmail.labels</strong> (khi bạn kết nối Gmail ở thẻ Gmail): app chỉ đọc nhãn hộp thư đến để lấy{" "}
          <strong>số thư chưa đọc</strong> và hiển thị ở trang Tổng quan. App không đọc tiêu đề, người gửi hay nội dung
          thư, không gửi, sửa hay xoá thư. Số thư chưa đọc không được lưu vào cơ sở dữ liệu.
        </li>
      </List>
    </Section>
  );
}

function ErrorReports() {
  return (
    <>
      <p>
        Khi có lỗi không lường trước ở máy chủ hoặc trình duyệt, lỗi đăng nhập hay lỗi của việc chạy nền, app gửi một
        báo cáo lỗi tới Sentry, dịch vụ theo dõi lỗi của bên thứ ba. Báo cáo gồm tên lỗi, mã lỗi, vị trí trong code
        (tên file, hàm, dòng, cột), ngữ cảnh (ví dụ phương thức và đường dẫn mẫu như /api/tasks/[id], lỗi xảy ra ở máy
        chủ hay trình duyệt, mã tham chiếu lỗi), mã sự kiện, thời điểm, mức độ, nền tảng, môi trường, phiên bản app, tên và phiên
        bản bộ công cụ Sentry.
        Với lỗi ở trình duyệt, vị trí trong code có thể là đường dẫn của trang đang mở (không kèm phần sau dấu ? hoặc
        #), trong đó có thể có mã không gian / dự án nội bộ.
      </p>
      <p>
        App lọc báo cáo trước khi gửi: nội dung báo cáo không có câu thông báo lỗi, email, tên của bạn, token, header,
        cookie hay nội dung bạn nhập. Báo cáo lỗi ở trình duyệt được gửi thẳng từ trình duyệt tới Sentry, nên Sentry
        thấy địa chỉ IP và thông tin trình duyệt của kết nối đó, và có thể lưu lại theo chính sách của họ. Từ địa chỉ IP,
        Sentry có thể suy ra vị trí gần đúng (thành phố, quốc gia) và ghi kèm báo cáo, kể cả khi đã tắt lưu địa chỉ IP.
      </p>
    </>
  );
}

function BrowserAndLogs() {
  return (
    <>
      <Section title="5. Google Picker và access token trên trình duyệt">
        <p>
          Khi bạn bấm chọn file từ Google Drive, máy chủ gửi cho trình duyệt một access token ngắn hạn (thường khoảng 1
          giờ) để mở Google Picker, và trình duyệt tải mã của Picker từ Google. Token này mang mọi quyền bạn đã cấp cho{" "}
          {APP_NAME}, kể cả quyền lịch nếu có. App không lưu token này trong trình duyệt và không ghi nó vào log.
        </p>
      </Section>
      <Section title="6. Log máy chủ và theo dõi lỗi">
        <p>
          Khi có lỗi, máy chủ ghi log gồm mã người dùng nội bộ, mã không gian / dự án / công việc, tên lỗi, mã lỗi,
          mã HTTP và vị trí trong code. Với lỗi app tự xử lý, gồm cả lỗi đăng nhập, app không ghi câu thông báo lỗi
          nên không chép nội dung bạn đã nhập hay thông tin tài khoản vào log. Lỗi app không bắt được (ví dụ khi hiển
          thị một trang) vẫn có thể được nền tảng Next.js ghi kèm thông báo lỗi, trong đó có thể có nội dung hoặc
          thông tin tài khoản. Vercel và Neon, là nhà cung cấp hạ tầng, có thể ghi log riêng (ví dụ địa chỉ IP, loại
          trình duyệt, đường dẫn truy cập) theo chính sách của họ.
        </p>
        <ErrorReports />
      </Section>
    </>
  );
}

function Disconnect() {
  return (
    <Section title="7. Ngắt kết nối và thu hồi quyền">
      <p>
        Trong app, dùng công tắc Google ở thanh bên để ngắt kết nối: app yêu cầu Google thu hồi quyền (gồm cả Drive và
        Lịch) rồi xoá access token và refresh token khỏi cơ sở dữ liệu. Bạn cũng có thể gỡ quyền tại{" "}
        <ExternalLink href={PERMISSIONS_URL}>{PERMISSIONS_URL}</ExternalLink>. Nếu app báo chỉ xoá được ở phía{" "}
        {APP_NAME}, hãy gỡ quyền tại trang đó. Nếu Google không thu hồi được và app báo ngắt kết nối thất bại, token
        vẫn còn: thử lại hoặc gỡ quyền tại trang trên. Công tắc chỉ hiện ở trạng thái bật khi bạn đã cấp quyền Drive
        hoặc xem lịch; trường hợp khác, dùng trang quyền của Google.
      </p>
      <p>
        <strong>Ngắt kết nối không xoá:</strong> tài khoản {APP_NAME} của bạn (tên, email, ảnh, mã tài khoản Google, ID
        token đã mã hoá), phiên đang đăng nhập, không gian, dự án, công việc, nhật ký, các mã liên kết với Google, file
        và thư mục trên Drive, sự kiện đã tạo trên lịch.
      </p>
    </Section>
  );
}

function Deletion() {
  return (
    <Section title="8. Yêu cầu xoá dữ liệu">
      <p>
        Bạn có thể xoá công việc, dự án, không gian ngay trong app. Nhật ký hoạt động liên quan không bị xoá theo: mọi
        dòng, kể cả tên dự án hoặc tên file trong đó, được giữ cho tới khi tài khoản bị xoá. App chưa có nút tự xoá
        tài khoản. Để xoá dữ liệu tài khoản, gửi email từ địa chỉ bạn dùng đăng nhập tới{" "}
        <ContactLink />. Chúng tôi sẽ xoá tài khoản cùng phiên, token, không gian, dự án, công việc và nhật ký trong cơ
        sở dữ liệu.
      </p>
      <p>
        Xoá dữ liệu trong {APP_NAME} không tự thu hồi quyền ở Google: hãy ngắt kết nối trong app trước, hoặc gỡ quyền
        tại <ExternalLink href={PERMISSIONS_URL}>trang quyền của tài khoản Google</ExternalLink>. File trên Drive và sự
        kiện trên lịch thuộc tài khoản Google của bạn nên vẫn còn; bạn tự xoá nếu muốn. Bản sao trong lịch sử khôi
        phục của Neon và log của Vercel có thể còn thêm một thời gian.
      </p>
    </Section>
  );
}

function GooglePolicy() {
  return (
    <Section title="9. Cách dùng dữ liệu Google (Limited Use)">
      <p>
        Việc {APP_NAME} sử dụng và chuyển cho ứng dụng khác thông tin nhận từ Google API tuân thủ{" "}
        <ExternalLink href={USER_DATA_POLICY_URL}>Google API Services User Data Policy</ExternalLink>, bao gồm các yêu
        cầu Limited Use:
      </p>
      <List>
        <li>Chỉ dùng dữ liệu Google để cung cấp các tính năng bạn thấy trong app.</li>
        <li>
          Không bán; không chuyển cho bên khác, ngoài các nhà cung cấp hạ tầng và theo dõi lỗi cần để vận hành app, trừ
          khi pháp luật yêu cầu.
        </li>
        <li>Không dùng cho quảng cáo và không dùng để huấn luyện mô hình AI.</li>
        <li>
          Không để người đọc dữ liệu, trừ khi bạn đồng ý, khi cần cho bảo mật hoặc xử lý sự cố lạm dụng, hoặc theo yêu
          cầu pháp luật.
        </li>
      </List>
    </Section>
  );
}

export function PrivacyPolicy() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:py-12">
      <article className="rounded-2xl border border-line bg-white px-5 py-8 text-sm leading-7 md:px-10">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">Chính sách bảo mật</h1>
        <p className="mt-2 text-muted">
          {APP_NAME} · Ngày hiệu lực: <time dateTime={EFFECTIVE_DATE}>{EFFECTIVE_DATE_LABEL}</time>
        </p>
        <p className="mt-4">
          {APP_NAME} là ứng dụng quản lý công việc, tài liệu và lịch Google. Trang này nói rõ app lưu gì, dùng quyền
          Google để làm gì và bạn kiểm soát dữ liệu thế nào.
        </p>
        <EnglishSummary />
        <CollectedData />
        <DriveAccess />
        <CalendarAccess />
        <GmailAccess />
        <BrowserAndLogs />
        <Disconnect />
        <Deletion />
        <GooglePolicy />
        <Section title="10. Liên hệ và thay đổi">
          <p>
            Câu hỏi về dữ liệu của bạn: <ContactLink />. Khi chính sách thay đổi, trang này được cập nhật kèm ngày hiệu
            lực mới.
          </p>
          <p>
            Xem thêm <InternalLink href="/terms">Điều khoản sử dụng</InternalLink>.
          </p>
        </Section>
      </article>
    </main>
  );
}
