// Điều khoản sử dụng công khai (/terms, T061). Server component thuần, prerender tĩnh: không đọc
// cookie, header, biến chế độ đăng nhập hay đồng hồ.
// Mỗi câu về hành vi của app phải đúng với code; chi tiết dữ liệu, ngắt kết nối và xoá tài khoản nằm ở
// /privacy, không chép lại ở đây. Sửa nội dung thì sửa cả ngày hiệu lực.
import { APP_NAME } from "@/core/app";
import { ContactLink, InternalLink, List, Section } from "./legal-parts";

const EFFECTIVE_DATE = "2026-12-21";
const EFFECTIVE_DATE_LABEL = "21/12/2026";

function EnglishSummary() {
  return (
    <section lang="en" className="mt-6 rounded-lg bg-brand-faint p-4">
      <h2 className="mb-2 text-base font-semibold">English summary</h2>
      <p>
        {APP_NAME} is a personal, free service for managing tasks, Google Drive documents and Google Calendar. You sign
        in with a Google account, are responsible for how you use the app, and must not use it unlawfully, access other
        people&apos;s data without permission, or disrupt the service. Your data remains yours; see the{" "}
        <InternalLink href="/privacy">Privacy Policy (in Vietnamese, with an English summary)</InternalLink>. The service relies on Google,
        Vercel, Neon and Sentry (error monitoring). We may stop providing it, or suspend the access of an account that
        breaks these terms or puts the service or other people at risk. These terms may change; the effective date above
        is then updated. It is
        provided &quot;as is&quot;, without warranties, and our liability is limited to the extent permitted by law;
        rights that cannot be excluded by law are not affected. Vietnamese law applies. Contact: <ContactLink />.
      </p>
    </section>
  );
}

function UsageSections() {
  return (
    <>
      <Section title="1. Ứng dụng là gì">
        <p>
          {APP_NAME} là ứng dụng quản lý công việc, tài liệu Google Drive và lịch Google. Đây là dịch vụ cá nhân, cung
          cấp miễn phí.
        </p>
      </Section>
      <Section title="2. Tài khoản Google">
        <p>
          Bạn đăng nhập bằng tài khoản Google của mình. Một số tính năng cần bạn cấp thêm quyền Google Drive hoặc
          Google Calendar; app dùng các quyền đó thế nào được nêu ở <InternalLink href="/privacy">Chính sách bảo mật</InternalLink>. Bạn
          tự giữ an toàn cho tài khoản Google của mình.
        </p>
      </Section>
      <Section title="3. Trách nhiệm của bạn và hành vi bị cấm">
        <p>Bạn chịu trách nhiệm về nội dung mình tạo, gắn vào app và về việc sử dụng app. Bạn không được:</p>
        <List>
          <li>Dùng app vào việc trái pháp luật.</li>
          <li>Lưu hoặc gắn vào app nội dung trái pháp luật hoặc xâm phạm quyền của người khác.</li>
          <li>Truy cập hoặc tìm cách truy cập dữ liệu, tài khoản, hệ thống mà bạn không được phép.</li>
          <li>Phát tán mã độc, phá hoại, làm gián đoạn hoặc cố ý làm quá tải dịch vụ.</li>
        </List>
      </Section>
    </>
  );
}

function DataSections() {
  return (
    <>
      <Section title="4. Dữ liệu của bạn">
        <p>
          Dữ liệu bạn tạo trong app vẫn thuộc về bạn. File trên Drive và sự kiện trên lịch nằm trong tài khoản Google
          của bạn. App lưu gì, dùng để làm gì và bạn kiểm soát ra sao được nêu ở{" "}
          <InternalLink href="/privacy">Chính sách bảo mật</InternalLink>.
        </p>
      </Section>
      <Section title="5. Dịch vụ của bên thứ ba">
        <p>
          {APP_NAME} dựa vào Google (đăng nhập, Drive, Calendar), Vercel (chạy ứng dụng), Neon (cơ sở dữ liệu) và Sentry (theo dõi lỗi). Việc
          bạn dùng dịch vụ Google còn theo điều khoản của Google. Khi các bên này gián đoạn hoặc thay đổi, một phần hay
          toàn bộ app có thể không hoạt động.
        </p>
      </Section>
      <Section title="6. Ngắt kết nối và yêu cầu xoá tài khoản">
        <p>
          Bạn có thể ngừng dùng app bất cứ lúc nào. Ngắt kết nối Google không xoá tài khoản {APP_NAME}. App chưa có nút
          tự xoá tài khoản; bạn gửi yêu cầu xoá qua email. Cách ngắt kết nối, cách gửi yêu cầu và phần dữ liệu được xoá
          hoặc còn lại được nêu ở <InternalLink href="/privacy">Chính sách bảo mật</InternalLink>.
        </p>
      </Section>
    </>
  );
}

function LegalSections() {
  return (
    <>
      <Section title="7. Ngừng cung cấp và khoá tài khoản">
        <p>
          Chúng tôi có thể thay đổi, tạm ngừng hoặc ngừng cung cấp một phần hay toàn bộ dịch vụ. Chúng tôi cũng có thể
          khoá quyền dùng app của tài khoản vi phạm điều khoản này hoặc gây rủi ro cho dịch vụ hay người khác.
        </p>
      </Section>
      <Section title="8. Không bảo đảm và giới hạn trách nhiệm">
        <p>
          Trong phạm vi pháp luật cho phép, app được cung cấp “nguyên trạng”, không kèm bảo đảm rằng app luôn sẵn sàng,
          không có lỗi, không mất dữ liệu hay phù hợp với một mục đích cụ thể.
        </p>
        <p>
          Trong phạm vi pháp luật cho phép, chúng tôi không chịu trách nhiệm cho thiệt hại phát sinh từ việc dùng hoặc
          không dùng được app, gồm cả mất dữ liệu, gián đoạn công việc hay lỡ hạn chót.
        </p>
        <p>Điều khoản này không loại trừ hay hạn chế quyền và trách nhiệm mà pháp luật không cho phép loại trừ.</p>
      </Section>
      <Section title="9. Luật áp dụng">
        <p>Điều khoản này được điều chỉnh bởi pháp luật Việt Nam.</p>
      </Section>
      <Section title="10. Thay đổi điều khoản">
        <p>Khi điều khoản thay đổi, trang này được cập nhật kèm ngày hiệu lực mới.</p>
      </Section>
      <Section title="11. Liên hệ">
        <p>
          Câu hỏi về điều khoản: <ContactLink />.
        </p>
      </Section>
    </>
  );
}

export function TermsOfService() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:py-12">
      <article className="rounded-2xl border border-line bg-white px-5 py-8 text-sm leading-7 md:px-10">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">Điều khoản sử dụng</h1>
        <p className="mt-2 text-muted">
          {APP_NAME} · Ngày hiệu lực: <time dateTime={EFFECTIVE_DATE}>{EFFECTIVE_DATE_LABEL}</time>
        </p>
        <p className="mt-4">Khi dùng {APP_NAME}, bạn đồng ý với các điều khoản dưới đây.</p>
        <EnglishSummary />
        <UsageSections />
        <DataSections />
        <LegalSections />
      </article>
    </main>
  );
}
