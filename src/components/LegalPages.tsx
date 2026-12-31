import { GlassButton } from '@glass-hq/liquid-glass/react';
import { ArrowLeft, ExternalLink, ShieldCheck } from 'lucide-react';

interface LegalPageProps {
  onBack: () => void;
}

export function PrivacyPolicyView({ onBack }: LegalPageProps) {
  return (
    <main className="mx-auto w-full max-w-[760px] px-4 pt-2 pb-16 sm:px-8 sm:pt-4">
      <div className="mb-5">
        <GlassButton type="button" onClick={onBack} className="text-[12.5px] font-medium">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>マイイベントへ戻る</span>
        </GlassButton>
      </div>

      <article className="apple-group-card space-y-7 p-6 sm:p-8">
        <header className="border-b border-[var(--hairline)] pb-5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] font-medium text-[#5e605c]">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Privacy Policy</span>
          </div>
          <h1 className="mt-3 text-[22px] font-bold tracking-[-0.025em] text-[#17161b]">
            プライバシーポリシー
          </h1>
          <p className="mt-1.5 text-[12.5px] text-[#8a8d87]">
            最終更新日：2026年12月31日 · 運営：lingmulongtai（norn）
          </p>
        </header>

        <section className="space-y-2.5 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">1. 取得する情報と利用目的</h2>
          <p>
            norn（以下「本サービス」、URL: https://norn.lingmulongtai.dev）は、アカウント登録不要で利用できるグループ日程調整・スケジューリング Web アプリです。本サービスが取り扱う情報は以下のとおりです。
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>日程調整データ（サーバー保存）</strong>：作成されたイベント名・説明・候補日・時間帯設定・締切日時、および回答者が任意で送信した表示名・コメント・参加可否（○／△）。これらは共有 URL を知る参加者に日程調整結果を表示するためのみに保存されます。
            </li>
            <li>
              <strong>ブラウザ内ローカルデータ（localStorage）</strong>：自分が作成または招待リンクから開いたイベントの履歴、自身の回答を後から編集するための識別子、任意で入力した iCal URL。これらは利用者のブラウザ内のみに保存され、他者へ共有されません。
            </li>
          </ul>
        </section>

        <section className="space-y-2.5 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">
            2. Google カレンダーデータ（Google OAuth）の取り扱い
          </h2>
          <p>
            利用者が任意で「Google アカウントで直接連携」を選択した場合、本サービスは Google Calendar API の読み取り専用スコープ（
            <code className="rounded bg-[#f4f5f2] px-1.5 py-0.5 text-[12px] text-[#17161b]">
              https://www.googleapis.com/auth/calendar.readonly
            </code>
            ）のみを要求します。
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>利用目的</strong>：対象イベントの候補日期間における利用者のカレンダー一覧および予定の開始・終了時刻・タイトルを取得し、利用者の画面上に「予定あり」として重ね表示したり、空いている枠を自動選択したりする機能（空き枠自動反映）のためだけに使用します。
            </li>
            <li>
              <strong>サーバー非保存・第三者非共有</strong>：Google から取得したアクセストークンおよびカレンダーの予定データは<strong>利用者のブラウザのメモリ内でのみ一時的に処理</strong>され、norn のサーバー・データベース・他の参加者・第三者へ送信・保存・共有されることは一切ありません。ページを閉じるか「解除」を押すと即座に破棄されます。
            </li>
            <li>
              <strong>広告・AI 学習への不使用</strong>：Google ユーザーデータを広告配信、マーケティング、データブローカーへの提供、または汎用 AI／機械学習モデルの学習に利用することは一切ありません。
            </li>
          </ul>
          <div className="mt-3 rounded-2xl border border-black/[0.06] bg-[#f7f8f5] p-4 text-[12.5px] leading-relaxed text-[#484a46]">
            <p className="font-semibold text-[#17161b]">
              Google API Services User Data Policy (Limited Use Disclosure)
            </p>
            <p className="mt-1.5">
              norn&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-[#17161b] underline underline-offset-2"
              >
                Google API Services User Data Policy
                <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
              </a>
              , including the Limited Use requirements.
            </p>
            <p className="mt-1.5">
              Google Calendar data (calendar list, event titles, and busy time ranges) is requested strictly read-only via{' '}
              <code>calendar.readonly</code>, processed solely client-side in your browser to overlay your personal busy blocks and auto-fill free scheduling slots, and is never transmitted to, stored on, or shared with norn servers or any third parties.
            </p>
          </div>
        </section>

        <section className="space-y-2.5 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">
            3. iCal URL / .ics ファイル読み込みについて
          </h2>
          <p>
            iCal URL 連携ではブラウザの CORS 制約を回避するため本サービスのプロキシ（
            <code className="rounded bg-[#f4f5f2] px-1.5 py-0.5 text-[12px]">
              /api/calendar/fetch-ics
            </code>
            ）経由でカレンダーテキストを中継しますが、中継データをサーバー側へ記録・保存することはありません。ローカルの `.ics` ファイルは完全にブラウザ内のみで解析されます。
          </p>
        </section>

        <section className="space-y-2.5 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">
            4. データの削除・連携解除方法
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Google 連携の解除</strong>：画面内の「解除」ボタンでブラウザ内の読込データを即座に消去できます。また、いつでも{' '}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#17161b] underline underline-offset-2"
              >
                Google アカウントのアクセス権管理
              </a>{' '}
              から norn へのアクセス許可を取り消すことができます。
            </li>
            <li>
              <strong>イベント・回答の削除</strong>：作成したイベントは「マイイベント」の「削除」ボタンからサーバー上のデータを完全に削除できます。回答も各イベントページからいつでも編集・削除可能です。
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">5. お問い合わせ</h2>
          <p>
            本ポリシーやデータの取り扱いに関するお問い合わせは、開発者連絡先（
            <a
              href="mailto:lingmulongtai200@gmail.com"
              className="font-medium text-[#17161b] underline underline-offset-2"
            >
              lingmulongtai200@gmail.com
            </a>
            ）または{' '}
            <a
              href="https://github.com/lingmulongtai/norn/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#17161b] underline underline-offset-2"
            >
              GitHub Issues
            </a>{' '}
            までご連絡ください。
          </p>
        </section>
      </article>
    </main>
  );
}

export function TermsView({ onBack }: LegalPageProps) {
  return (
    <main className="mx-auto w-full max-w-[760px] px-4 pt-2 pb-16 sm:px-8 sm:pt-4">
      <div className="mb-5">
        <GlassButton type="button" onClick={onBack} className="text-[12.5px] font-medium">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>マイイベントへ戻る</span>
        </GlassButton>
      </div>

      <article className="apple-group-card space-y-6 p-6 sm:p-8">
        <header className="border-b border-[var(--hairline)] pb-5">
          <div className="inline-flex items-center rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] font-medium text-[#5e605c]">
            Terms of Service
          </div>
          <h1 className="mt-3 text-[22px] font-bold tracking-[-0.025em] text-[#17161b]">
            利用規約
          </h1>
          <p className="mt-1.5 text-[12.5px] text-[#8a8d87]">
            最終更新日：2026年12月31日 · 運営：lingmulongtai（norn）
          </p>
        </header>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">1. 適用</h2>
          <p>
            本規約は、norn（https://norn.lingmulongtai.dev）が提供する日程調整・スケジューリング機能の利用条件を定めるものです。利用者は本規約に同意のうえ本サービスを利用するものとします。
          </p>
        </section>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">2. 禁止事項</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>法令または公序良俗に違反する目的での利用</li>
            <li>本サービスのサーバーやネットワークに過度な負荷をかける行為、不正アクセス</li>
            <li>他人の個人情報・機密情報を本人の許可なく公開イベントへ記載する行為</li>
          </ul>
        </section>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">3. 免責事項・サービス変更</h2>
          <p>
            本サービスは現状有姿（AS IS）で無償提供されます。システム障害・データ消失・メンテナンス・仕様変更等により利用者に生じた損害について、運営者は故意または重過失がある場合を除き責任を負いません。
          </p>
        </section>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">4. 連絡先</h2>
          <p>
            お問い合わせは{' '}
            <a
              href="mailto:lingmulongtai200@gmail.com"
              className="font-medium text-[#17161b] underline underline-offset-2"
            >
              lingmulongtai200@gmail.com
            </a>{' '}
            までご連絡ください。
          </p>
        </section>
      </article>
    </main>
  );
}
