import { GlassButton } from '@glass-hq/liquid-glass/react';
import { ArrowLeft, ExternalLink, ShieldCheck } from 'lucide-react';
import { useI18n, type Locale } from '../lib/i18n';

interface LegalPageProps {
  onBack: () => void;
}

interface PrivacyCopy {
  title: string;
  updated: string;
  s1Heading: string;
  s1Intro: string;
  s1Item1Title: string;
  s1Item1Body: string;
  s1Item2Title: string;
  s1Item2Body: string;
  s2Heading: string;
  s2IntroBefore: string;
  s2IntroAfter: string;
  s2Item1Title: string;
  s2Item1Body: string;
  s2Item2Title: string;
  s2Item2Body: string;
  s2Item3Title: string;
  s2Item3Body: string;
  s2Item4Title: string;
  s2Item4Body: string;
  s3Heading: string;
  s3Before: string;
  s3After: string;
  s4Heading: string;
  s4Item1Title: string;
  s4Item1Before: string;
  s4Item1Link: string;
  s4Item1After: string;
  s4Item2Title: string;
  s4Item2Body: string;
  s5Heading: string;
  s5Before: string;
  s5Or: string;
  s5After: string;
}

const PRIVACY_COPY: Record<Locale, PrivacyCopy> = {
  ja: {
    title: 'プライバシーポリシー',
    updated: '最終更新日：2027年1月2日 · 運営：lingmulongtai（norn）',
    s1Heading: '1. 取得する情報と利用目的',
    s1Intro:
      'norn（以下「本サービス」、URL: https://norn.lingmulongtai.dev）は、アカウント登録不要で利用できるグループ日程調整・スケジューリング Web アプリです。本サービスが取り扱う情報は以下のとおりです。',
    s1Item1Title: '日程調整データ（サーバー保存）',
    s1Item1Body:
      '：作成されたイベント名・説明・候補日・時間帯設定・締切日時、および回答者が任意で送信した表示名・コメント・参加可否（○／△）。これらは共有 URL を知る参加者に日程調整結果を表示するためのみに保存されます。',
    s1Item2Title: 'ブラウザ内ローカルデータ（localStorage）',
    s1Item2Body:
      '：自分が作成または招待リンクから開いたイベントの履歴、自身の回答を後から編集するための識別子、任意で入力した iCal URL、表示言語設定。これらは利用者のブラウザ内のみに保存され、他者へ共有されません。',
    s2Heading: '2. Google カレンダーデータ（Google OAuth）の取り扱い',
    s2IntroBefore:
      '利用者が任意で「Googleカレンダーと直接連携」を選択した場合、本サービスは Google Calendar API の読み取り専用スコープ（',
    s2IntroAfter: '）のみを要求します。',
    s2Item1Title: '利用目的',
    s2Item1Body:
      '：対象イベントの候補日期間における利用者のカレンダー一覧および予定の開始・終了時刻・タイトルを取得し、利用者の画面上に「予定あり」として重ね表示したり、空いている枠を自動選択したりする機能（空き枠自動反映）のためだけに使用します。',
    s2Item2Title: 'サーバー非保存・第三者非共有',
    s2Item2Body:
      '：Google から取得したアクセストークンおよびカレンダーの予定データは利用者のブラウザのメモリ内でのみ一時的に処理され、norn のサーバー・データベース・他の参加者・第三者へ送信・保存・共有されることは一切ありません。ページを閉じるか「解除」を押すと即座に破棄されます。',
    s2Item3Title: '広告・AI 学習への不使用',
    s2Item3Body:
      '：Google ユーザーデータを広告配信、マーケティング、データブローカーへの提供、または汎用 AI／機械学習モデルの学習に利用することは一切ありません。',
    s2Item4Title: 'セキュリティ保護策と保持期間',
    s2Item4Body:
      '：Google Calendar API との通信はすべて利用者のブラウザから Google へ直接 HTTPS／TLS で暗号化送信されます。取得した短命の OAuth アクセストークンおよび予定データはブラウザのメモリ内のみに保持され、Cookie・localStorage・サーバーログ・データベースへ永続保存されることは一切ありません（サーバー側からのアクセス不可）。永続保持期間はゼロであり、「解除」ボタンの押下またはタブを閉じた時点で即座に破棄され、アクセストークンも短時間（通常約1時間）で自動失効します。',
    s3Heading: '3. iCal URL / .ics ファイル読み込みについて',
    s3Before: 'iCal URL 連携ではブラウザの CORS 制約を回避するため本サービスのプロキシ（',
    s3After:
      '）経由でカレンダーテキストを中継しますが、中継データをサーバー側へ記録・保存することはありません。ローカルの .ics ファイルは完全にブラウザ内のみで解析されます。',
    s4Heading: '4. データの削除・連携解除方法',
    s4Item1Title: 'Google 連携の解除',
    s4Item1Before: '：画面内の「解除」ボタンでブラウザ内の読込データを即座に消去できます。また、いつでも ',
    s4Item1Link: 'Google アカウントのアクセス権管理',
    s4Item1After: ' から norn へのアクセス許可を取り消すことができます。',
    s4Item2Title: 'イベント・回答の削除',
    s4Item2Body:
      '：作成したイベントは「マイイベント」の「削除」ボタンからサーバー上のデータを完全に削除できます。回答も各イベントページからいつでも編集・削除可能です。',
    s5Heading: '5. お問い合わせ',
    s5Before: '本ポリシーやデータの取り扱いに関するお問い合わせは、開発者連絡先（',
    s5Or: '）または ',
    s5After: ' までご連絡ください。',
  },
  en: {
    title: 'Privacy Policy',
    updated: 'Last updated: January 2, 2027 · Operated by lingmulongtai (norn)',
    s1Heading: '1. Information We Collect & Purpose of Use',
    s1Intro:
      'norn (https://norn.lingmulongtai.dev) is a no-sign-up group scheduling web application. The data handled by norn is strictly limited to the following:',
    s1Item1Title: 'Scheduling Poll Data (stored on server)',
    s1Item1Body:
      ': Event titles, descriptions, candidate dates, time-slot settings, response deadlines, and participant responses (display name, optional note, and availability marks). This data is stored solely to display shared scheduling results to people who have the poll link.',
    s1Item2Title: 'Browser Local Storage (localStorage)',
    s1Item2Body:
      ': Your history of polls you created or opened via invite links, an identifier to edit your own response later, an optional iCal URL, and your language preference. This data stays strictly in your browser and is never shared with others.',
    s2Heading: '2. Google Calendar Data (Google OAuth)',
    s2IntroBefore:
      'When you optionally click "Connect Google Calendar", norn requests only the read-only Google Calendar API scope (',
    s2IntroAfter: ').',
    s2Item1Title: 'Purpose of Use',
    s2Item1Body:
      ': norn reads your visible calendar list and event time ranges/titles within the poll’s candidate date window solely to overlay your personal busy blocks on screen and optionally auto-fill your free time slots.',
    s2Item2Title: 'Zero Server Storage & Zero Sharing',
    s2Item2Body:
      ': Your Google access token and fetched calendar events are processed exclusively in your browser’s memory. They are never transmitted to, stored on, or shared with norn servers, other poll participants, or any third parties. Closing the tab or clicking "Clear" discards them immediately.',
    s2Item3Title: 'No Advertising or AI Training',
    s2Item3Body:
      ': Google user data is never used for advertising, marketing, data brokerage, or training generalized AI / machine learning models.',
    s2Item4Title: 'Security Safeguards & Retention',
    s2Item4Body:
      ': All Google Calendar API requests are encrypted in transit via HTTPS/TLS directly between your browser and Google. Short-lived OAuth access tokens and fetched events are held strictly in browser memory and are never persisted to cookies, localStorage, server logs, or databases, eliminating backend storage and staff access. Persistent retention is zero: data is discarded immediately when you click "Clear" or close the browser tab, and the OAuth access token expires automatically (typically within ~1 hour).',
    s3Heading: '3. iCal URLs & Local .ics Files',
    s3Before: 'To bypass browser CORS restrictions when loading an iCal URL, norn relays the calendar text through ',
    s3After:
      ' without logging or storing its contents on the server. Local .ics files are parsed entirely inside your browser.',
    s4Heading: '4. Data Deletion & Revoking Access',
    s4Item1Title: 'Disconnect Google Calendar',
    s4Item1Before: ': Click "Clear" inside the calendar panel to immediately remove fetched events from memory. You can also revoke norn’s access anytime via ',
    s4Item1Link: 'Google Account Permissions',
    s4Item1After: '.',
    s4Item2Title: 'Delete Polls & Responses',
    s4Item2Body:
      ': Poll creators can permanently delete an event from the server via "My Events". Responses can be edited or deleted anytime directly on the poll page.',
    s5Heading: '5. Contact',
    s5Before: 'For privacy questions or data inquiries, please contact the developer at ',
    s5Or: ' or via ',
    s5After: '.',
  },
  zh: {
    title: '隐私政策',
    updated: '最后更新：2027年1月2日 · 运营：lingmulongtai（norn）',
    s1Heading: '1. 收集的信息与使用目的',
    s1Intro:
      'norn（https://norn.lingmulongtai.dev）是一款免注册群组日程协调 Web 应用。本服务处理的数据仅限于以下内容：',
    s1Item1Title: '日程协调数据（服务器存储）',
    s1Item1Body:
      '：活动标题、说明、候选日期、时段配置、截止时间，以及参与者主动提交的显示名称、备注与可参加时间。仅用于向持有分享链接的成员展示统计结果。',
    s1Item2Title: '浏览器本地数据（localStorage）',
    s1Item2Body:
      '：你在本浏览器中创建或打开过的活动记录、用于后续修改回复的本地标识、选填的 iCal URL 及语言偏好。仅保存在本地浏览器，不会共享给他人。',
    s2Heading: '2. Google 日历数据（Google OAuth）处理方式',
    s2IntroBefore: '当你主动选择“直连 Google 日历”时，本服务仅申请只读权限（',
    s2IntroAfter: '）。',
    s2Item1Title: '使用目的',
    s2Item1Body:
      '：仅在活动候选日期范围内读取你的日历列表及行程时间/标题，用于在你的界面上叠加显示忙碌时段，并支持一键自动勾选空闲时间。',
    s2Item2Title: '不经服务器保存、不向第三方共享',
    s2Item2Body:
      '：获取的访问令牌和日程数据仅在你的浏览器内存中临时处理，绝不会上传、保存至 norn 服务器或共享给其他参与者及第三方。关闭页面或点击“清除”即刻销毁。',
    s2Item3Title: '不用于广告或 AI 训练',
    s2Item3Body: '：绝不会将 Google 用户数据用于广告投放、营销、数据交易或通用 AI/机器学习模型训练。',
    s2Item4Title: '安全保护措施与保留期限',
    s2Item4Body:
      '：所有 Google Calendar API 请求均由浏览器直接通过 HTTPS/TLS 加密连接发送至 Google。短期 OAuth 访问令牌与行程数据仅驻留在浏览器内存中，绝不会写入 Cookie、localStorage、服务器日志或数据库，服务器端无权访问。持久化保留时间为零：点击“清除”或关闭标签页时立即销毁，访问令牌也会自动过期（通常约 1 小时）。',
    s3Heading: '3. iCal URL 与本地 .ics 文件',
    s3Before: '为解决浏览器 CORS 限制，iCal URL 会通过 ',
    s3After: ' 转发文本，服务器绝不记录或存储日程内容。本地 .ics 文件完全在浏览器内解析。',
    s4Heading: '4. 数据删除与撤销授权',
    s4Item1Title: '断开 Google 授权',
    s4Item1Before: '：点击“清除”可立即移除内存中的日程数据，也可随时在 ',
    s4Item1Link: 'Google 账号权限管理',
    s4Item1After: ' 中撤销对 norn 的授权。',
    s4Item2Title: '删除活动与回复',
    s4Item2Body: '：发起人可在“我的活动”中彻底删除服务器上的活动数据；参与者也可随时在活动页面修改或删除回复。',
    s5Heading: '5. 联系方式',
    s5Before: '如有隐私相关疑问，请联系开发者：',
    s5Or: ' 或通过 ',
    s5After: ' 反馈。',
  },
  'zh-TW': {
    title: '隱私權政策',
    updated: '最後更新：2027年1月2日 · 營運：lingmulongtai（norn）',
    s1Heading: '1. 蒐集的資訊與使用目的',
    s1Intro:
      'norn（https://norn.lingmulongtai.dev）是一款免註冊群組日程協調 Web 應用。本服務處理的資料僅限於以下項目：',
    s1Item1Title: '日程協調資料（伺服器儲存）',
    s1Item1Body:
      '：活動標題、說明、候選日期、時段設定、截止時間，以及參與者主動提交的顯示名稱、備註與可參加時間。僅用於向持有分享連結的成員顯示統計結果。',
    s1Item2Title: '瀏覽器本機資料（localStorage）',
    s1Item2Body:
      '：你在此瀏覽器建立或開啟過的活動紀錄、用於後續修改回覆的本機識別碼、選填的 iCal URL 及語言偏好。僅保存於本機瀏覽器，不會分享給他人。',
    s2Heading: '2. Google 日曆資料（Google OAuth）處理方式',
    s2IntroBefore: '當你主動選擇「直連 Google 日曆」時，本服務僅申請唯讀權限（',
    s2IntroAfter: '）。',
    s2Item1Title: '使用目的',
    s2Item1Body:
      '：僅於活動候選日期範圍內讀取你的日曆清單與行程時間/標題，用於在你畫面上疊加顯示忙碌時段，並支援一鍵自動勾選空檔。',
    s2Item2Title: '不經伺服器儲存、不向第三方分享',
    s2Item2Body:
      '：取得的存取權杖與行程資料僅於你的瀏覽器記憶體內暫時處理，絕不會上傳、儲存至 norn 伺服器或分享給其他參與者及第三方。關閉分頁或按下「清除」即刻銷毀。',
    s2Item3Title: '不用於廣告或 AI 訓練',
    s2Item3Body: '：絕不會將 Google 使用者資料用於廣告投放、行銷、資料交易或通用 AI/機器學習模型訓練。',
    s2Item4Title: '安全保護措施與保留期間',
    s2Item4Body:
      '：所有 Google Calendar API 請求皆由瀏覽器直接透過 HTTPS/TLS 加密傳送至 Google。短期 OAuth 存取權杖與行程資料僅存於瀏覽器記憶體內，絕不寫入 Cookie、localStorage、伺服器日誌或資料庫，伺服器端無法存取。永久保留期間為零：點擊「清除」或關閉分頁即刻銷毀，存取權杖亦會自動失效（通常約 1 小時）。',
    s3Heading: '3. iCal URL 與本機 .ics 檔案',
    s3Before: '為克服瀏覽器 CORS 限制，iCal URL 會透過 ',
    s3After: ' 中繼文字內容，伺服器絕不記錄或保存行程資料。本機 .ics 檔案完全在瀏覽器內解析。',
    s4Heading: '4. 資料刪除與撤銷授權',
    s4Item1Title: '中斷 Google 授權',
    s4Item1Before: '：點擊「清除」即可移除記憶體內的行程資料，亦可隨時於 ',
    s4Item1Link: 'Google 帳戶權限管理',
    s4Item1After: ' 撤銷對 norn 的存取權限。',
    s4Item2Title: '刪除活動與回覆',
    s4Item2Body: '：發起人可在「我的活動」永久刪除伺服器上的活動資料；參與者亦可隨時於活動頁面編輯或刪除回覆。',
    s5Heading: '5. 聯絡方式',
    s5Before: '如有隱私相關疑問，請聯絡開發者：',
    s5Or: ' 或透過 ',
    s5After: ' 回報。',
  },
  ko: {
    title: '개인정보 처리방침',
    updated: '최종 수정일: 2027년 1월 2일 · 운영: lingmulongtai (norn)',
    s1Heading: '1. 수집하는 정보 및 이용 목적',
    s1Intro:
      'norn(https://norn.lingmulongtai.dev)은 회원가입 없이 사용하는 그룹 일정 조율 웹 앱입니다. 본 서비스가 다루는 정보는 아래와 같습니다.',
    s1Item1Title: '일정 조율 데이터(서버 저장)',
    s1Item1Body:
      ': 생성된 이벤트 제목, 설명, 후보 날짜, 시간대 설정, 마감 일시 및 참여자가 입력한 표시 이름, 메모, 가능 여부. 공유 링크를 가진 참여자에게 집계 결과를 표시하기 위한 용도로만 저장됩니다.',
    s1Item2Title: '브라우저 로컬 데이터(localStorage)',
    s1Item2Body:
      ': 내가 만들거나 초대 링크로 연 이벤트 기록, 추후 응답 수정을 위한 식별자, 선택 입력한 iCal URL, 언어 설정. 이 데이터는 브라우저 내부에만 저장되며 타인과 공유되지 않습니다.',
    s2Heading: '2. Google 캘린더 데이터(Google OAuth) 처리',
    s2IntroBefore:
      '사용자가 직접 "Google 캘린더 바로 연동"을 선택한 경우, 본 서비스는 읽기 전용 권한(',
    s2IntroAfter: ')만 요청합니다.',
    s2Item1Title: '이용 목적',
    s2Item1Body:
      ': 후보 날짜 기간의 캘린더 목록 및 일정 시간·제목을 읽어와 화면에 개인 일정을 겹쳐 보여주고 빈 시간을 자동 선택하는 기능에만 사용합니다.',
    s2Item2Title: '서버 미저장 및 제3자 비공유',
    s2Item2Body:
      ': Google 액세스 토큰과 일정 데이터는 사용자 브라우저 메모리에서만 일시 처리되며, norn 서버·DB·다른 참여자·제3자에게 전송되거나 저장되지 않습니다. 탭을 닫거나 "해제"를 누르면 즉시 폐기됩니다.',
    s2Item3Title: '광고 및 AI 학습 미사용',
    s2Item3Body:
      ': Google 사용자 데이터를 광고, 마케팅, 데이터 중개 또는 범용 AI/머신러닝 모델 학습에 절대 사용하지 않습니다.',
    s2Item4Title: '보안 보호 조치 및 보유 기간',
    s2Item4Body:
      ': 모든 Google Calendar API 요청은 브라우저에서 Google로 직접 HTTPS/TLS 암호화 통신을 통해 전송됩니다. 단기 OAuth 액세스 토큰과 일정 데이터는 브라우저 메모리에서만 유지되며 쿠키·localStorage·서버 로그·DB에 영구 저장되지 않아 서버 측 접근이 불가능합니다. 영구 보유 기간은 없으며 "해제"를 누르거나 탭을 닫는 즉시 폐기되고, 액세스 토큰도 자동으로 만료됩니다(통상 약 1시간).',
    s3Heading: '3. iCal URL 및 로컬 .ics 파일',
    s3Before: 'iCal URL 불러오기 시 브라우저 CORS 제약을 피하기 위해 ',
    s3After:
      ' 프록시를 통해 중계하지만 서버에 내용을 기록하거나 저장하지 않습니다. 로컬 .ics 파일은 완전히 브라우저 내에서만 분석됩니다.',
    s4Heading: '4. 데이터 삭제 및 연동 해제',
    s4Item1Title: 'Google 연동 해제',
    s4Item1Before: ': 화면의 "해제" 버튼으로 메모리의 일정을 즉시 삭제할 수 있으며, 언제든 ',
    s4Item1Link: 'Google 계정 권한 관리',
    s4Item1After: '에서 norn의 접근 권한을 철회할 수 있습니다.',
    s4Item2Title: '이벤트 및 응답 삭제',
    s4Item2Body:
      ': 생성한 이벤트는 "내 이벤트"에서 서버 데이터를 영구 삭제할 수 있으며, 응답도 각 페이지에서 언제든 수정·삭제 가능합니다.',
    s5Heading: '5. 문의처',
    s5Before: '개인정보 관련 문의는 개발자 이메일(',
    s5Or: ') 또는 ',
    s5After: '로 연락해 주세요.',
  },
  es: {
    title: 'Política de privacidad',
    updated: 'Última actualización: 2 de enero de 2027 · Operado por lingmulongtai (norn)',
    s1Heading: '1. Información recopilada y finalidad',
    s1Intro:
      'norn (https://norn.lingmulongtai.dev) es una aplicación web de coordinación de horarios sin registro. Los datos tratados se limitan estrictamente a:',
    s1Item1Title: 'Datos de encuestas (almacenados en servidor)',
    s1Item1Body:
      ': Título, descripción, fechas candidatas, configuración de franjas, fecha límite y respuestas voluntarias (nombre visible, nota opcional y disponibilidad). Solo se guardan para mostrar resultados a quienes tengan el enlace compartido.',
    s1Item2Title: 'Almacenamiento local del navegador (localStorage)',
    s1Item2Body:
      ': Historial de eventos creados o abiertos por ti, identificador local para editar tu respuesta, URL iCal opcional y preferencia de idioma. Nunca se comparte con otros.',
    s2Heading: '2. Datos de Google Calendar (Google OAuth)',
    s2IntroBefore:
      'Si eliges conectar Google Calendar, norn solicita únicamente el permiso de solo lectura (',
    s2IntroAfter: ').',
    s2Item1Title: 'Finalidad',
    s2Item1Body:
      ': Leer tus calendarios visibles y bloques ocupados dentro del rango de la encuesta únicamente para superponerlos en pantalla y autorrellenar tus horas libres.',
    s2Item2Title: 'Sin almacenamiento en servidor ni terceros',
    s2Item2Body:
      ': El token y los eventos obtenidos se procesan exclusivamente en la memoria del navegador y jamás se envían, guardan ni comparten con los servidores de norn, otros asistentes o terceros. Se descartan al cerrar la pestaña o pulsar "Quitar".',
    s2Item3Title: 'Sin publicidad ni entrenamiento de IA',
    s2Item3Body:
      ': Los datos de Google nunca se utilizan para publicidad, marketing, venta de datos ni entrenamiento de modelos de IA o aprendizaje automático.',
    s2Item4Title: 'Medidas de seguridad y retención',
    s2Item4Body:
      ': Todas las solicitudes a Google Calendar API se transmiten directamente desde tu navegador a Google cifradas mediante HTTPS/TLS. Los tokens OAuth de corta duración y los eventos se mantienen únicamente en la memoria del navegador y nunca se guardan en cookies, localStorage, registros ni bases de datos del servidor. La retención persistente es cero: los datos se descartan al pulsar "Quitar" o cerrar la pestaña y el token expira automáticamente (normalmente en ~1 hora).',
    s3Heading: '3. URLs iCal y archivos .ics locales',
    s3Before: 'Para evitar restricciones CORS del navegador, las URLs iCal pasan por ',
    s3After:
      ' sin registrar ni almacenar el contenido en el servidor. Los archivos .ics locales se analizan por completo en tu navegador.',
    s4Heading: '4. Eliminación de datos y revocación',
    s4Item1Title: 'Desconectar Google Calendar',
    s4Item1Before: ': Pulsa "Quitar" para borrar los eventos de memoria al instante. También puedes revocar el acceso en ',
    s4Item1Link: 'Permisos de tu cuenta de Google',
    s4Item1After: '.',
    s4Item2Title: 'Eliminar eventos y respuestas',
    s4Item2Body:
      ': Los organizadores pueden eliminar permanentemente un evento desde "Mis eventos". Las respuestas se pueden editar o eliminar en cualquier momento desde la encuesta.',
    s5Heading: '5. Contacto',
    s5Before: 'Para consultas sobre privacidad, escribe a ',
    s5Or: ' o mediante ',
    s5After: '.',
  },
};

interface TermsCopy {
  title: string;
  updated: string;
  s1Heading: string;
  s1Body: string;
  s2Heading: string;
  s2Items: [string, string, string];
  s3Heading: string;
  s3Body: string;
  s4Heading: string;
  s4Before: string;
  s4After: string;
}

const TERMS_COPY: Record<Locale, TermsCopy> = {
  ja: {
    title: '利用規約',
    updated: '最終更新日：2026年12月31日 · 運営：lingmulongtai（norn）',
    s1Heading: '1. 適用',
    s1Body:
      '本規約は、norn（https://norn.lingmulongtai.dev）が提供する日程調整・スケジューリング機能の利用条件を定めるものです。利用者は本規約に同意のうえ本サービスを利用するものとします。',
    s2Heading: '2. 禁止事項',
    s2Items: [
      '法令または公序良俗に違反する目的での利用',
      '本サービスのサーバーやネットワークに過度な負荷をかける行為、不正アクセス',
      '他人の個人情報・機密情報を本人の許可なく公開イベントへ記載する行為',
    ],
    s3Heading: '3. 免責事項・サービス変更',
    s3Body:
      '本サービスは現状有姿（AS IS）で無償提供されます。システム障害・データ消失・メンテナンス・仕様変更等により利用者に生じた損害について、運営者は故意または重過失がある場合を除き責任を負いません。',
    s4Heading: '4. 連絡先',
    s4Before: 'お問い合わせは ',
    s4After: ' までご連絡ください。',
  },
  en: {
    title: 'Terms of Service',
    updated: 'Last updated: December 31, 2026 · Operated by lingmulongtai (norn)',
    s1Heading: '1. Scope',
    s1Body:
      'These terms govern your use of the scheduling and polling features provided by norn (https://norn.lingmulongtai.dev). By using norn, you agree to these terms.',
    s2Heading: '2. Prohibited Conduct',
    s2Items: [
      'Using the service for any unlawful or harmful purpose.',
      'Placing excessive load on servers/networks or attempting unauthorized access.',
      'Posting another person’s private or confidential information in shared polls without permission.',
    ],
    s3Heading: '3. Disclaimer & Service Changes',
    s3Body:
      'norn is provided free of charge on an "AS IS" basis. Except in cases of willful misconduct or gross negligence, the operator is not liable for damages arising from outages, data loss, maintenance, or feature changes.',
    s4Heading: '4. Contact',
    s4Before: 'For inquiries, please contact ',
    s4After: '.',
  },
  zh: {
    title: '服务条款',
    updated: '最后更新：2026年12月31日 · 运营：lingmulongtai（norn）',
    s1Heading: '1. 适用范围',
    s1Body:
      '本条款适用于 norn（https://norn.lingmulongtai.dev）提供的日程协调与统计功能。使用本服务即表示你同意本条款。',
    s2Heading: '2. 禁止行为',
    s2Items: [
      '将本服务用于违反法律法规或公序良俗的目的',
      '对服务器或网络造成过度负载、或实施未经授权的访问',
      '未经他人许可在共享活动中填写他人的个人隐私或机密信息',
    ],
    s3Heading: '3. 免责声明与服务变更',
    s3Body:
      '本服务按“现状（AS IS）”免费提供。除运营者存在故意或重大过失外，因系统故障、数据丢失、维护或功能变更造成的损失不承担责任。',
    s4Heading: '4. 联系方式',
    s4Before: '如有疑问，请联系 ',
    s4After: '。',
  },
  'zh-TW': {
    title: '服務條款',
    updated: '最後更新：2026年12月31日 · 營運：lingmulongtai（norn）',
    s1Heading: '1. 適用範圍',
    s1Body:
      '本條款規範 norn（https://norn.lingmulongtai.dev）所提供日程協調功能之使用條件。使用本服務即表示你同意本條款。',
    s2Heading: '2. 禁止事項',
    s2Items: [
      '將本服務用於違反法令或公序良俗之目的',
      '對本服務伺服器或網路造成過度負擔、或進行未授權存取',
      '未經本人許可於共享活動中刊載他人之個人資料或機密資訊',
    ],
    s3Heading: '3. 免責聲明與服務變更',
    s3Body:
      '本服務以「現狀（AS IS）」免費提供。除營運者有故意或重大過失外，因系統異常、資料遺失、維護或規格變更所致損害不負賠償責任。',
    s4Heading: '4. 聯絡方式',
    s4Before: '如有任何問題，請聯絡 ',
    s4After: '。',
  },
  ko: {
    title: '이용약관',
    updated: '최종 수정일: 2026년 12월 31일 · 운영: lingmulongtai (norn)',
    s1Heading: '1. 적용 범위',
    s1Body:
      '본 약관은 norn(https://norn.lingmulongtai.dev)이 제공하는 일정 조율 서비스의 이용 조건을 정합니다. 서비스를 이용함으로써 본 약관에 동의하게 됩니다.',
    s2Heading: '2. 금지 사항',
    s2Items: [
      '법령 또는 공서양속에 반하는 목적의 이용',
      '서버 및 네트워크에 과도한 부하를 주거나 비인가 접근을 시도하는 행위',
      '타인의 개인정보·기밀정보를 동의 없이 공유 이벤트에 기재하는 행위',
    ],
    s3Heading: '3. 면책 및 서비스 변경',
    s3Body:
      '본 서비스는 현재 상태(AS IS) 그대로 무료로 제공됩니다. 운영자의 고의 또는 중대한 과실이 없는 한, 시스템 장애·데이터 손실·점검·기능 변경으로 인한 손해에 책임을 지지 않습니다.',
    s4Heading: '4. 문의처',
    s4Before: '문의 사항은 ',
    s4After: '로 연락해 주세요.',
  },
  es: {
    title: 'Términos de servicio',
    updated: 'Última actualización: 31 de diciembre de 2026 · Operado por lingmulongtai (norn)',
    s1Heading: '1. Alcance',
    s1Body:
      'Estos términos regulan el uso de las funciones de coordinación de horarios de norn (https://norn.lingmulongtai.dev). Al usar el servicio aceptas estos términos.',
    s2Heading: '2. Usos prohibidos',
    s2Items: [
      'Usar el servicio con fines ilícitos o perjudiciales.',
      'Sobrecargar los servidores o intentar accesos no autorizados.',
      'Publicar datos personales o confidenciales de terceros sin su permiso.',
    ],
    s3Heading: '3. Exención de responsabilidad y cambios',
    s3Body:
      'El servicio se ofrece de forma gratuita "tal cual" (AS IS). Salvo dolo o negligencia grave, el operador no se responsabiliza por interrupciones, pérdida de datos o cambios en el servicio.',
    s4Heading: '4. Contacto',
    s4Before: 'Para cualquier consulta, escribe a ',
    s4After: '.',
  },
};

export function PrivacyPolicyView({ onBack }: LegalPageProps) {
  const { locale, t } = useI18n();
  const c = PRIVACY_COPY[locale] ?? PRIVACY_COPY.en;

  return (
    <main className="mx-auto w-full max-w-[760px] px-4 pt-2 pb-16 sm:px-8 sm:pt-4">
      <div className="mb-5">
        <GlassButton type="button" onClick={onBack} className="text-[12.5px] font-medium">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>{t('legal.back')}</span>
        </GlassButton>
      </div>

      <article className="apple-group-card space-y-7 p-6 sm:p-8">
        <header className="border-b border-[var(--hairline)] pb-5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] font-medium text-[#5e605c]">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Privacy Policy</span>
          </div>
          <h1 className="mt-3 text-[22px] font-bold tracking-[-0.025em] text-[#17161b]">
            {c.title}
          </h1>
          <p className="mt-1.5 text-[12.5px] text-[#8a8d87]">{c.updated}</p>
        </header>

        <section className="space-y-2.5 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s1Heading}</h2>
          <p>{c.s1Intro}</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>{c.s1Item1Title}</strong>
              {c.s1Item1Body}
            </li>
            <li>
              <strong>{c.s1Item2Title}</strong>
              {c.s1Item2Body}
            </li>
          </ul>
        </section>

        <section className="space-y-2.5 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s2Heading}</h2>
          <p>
            {c.s2IntroBefore}
            <code className="rounded bg-[#f4f5f2] px-1.5 py-0.5 text-[12px] text-[#17161b]">
              https://www.googleapis.com/auth/calendar.readonly
            </code>
            {c.s2IntroAfter}
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>{c.s2Item1Title}</strong>
              {c.s2Item1Body}
            </li>
            <li>
              <strong>{c.s2Item2Title}</strong>
              {c.s2Item2Body}
            </li>
            <li>
              <strong>{c.s2Item3Title}</strong>
              {c.s2Item3Body}
            </li>
            <li>
              <strong>{c.s2Item4Title}</strong>
              {c.s2Item4Body}
            </li>
          </ul>
          {/* Official English disclosure always retained verbatim for Google API verification */}
          <div className="mt-3 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] p-4 text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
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
              <code>calendar.readonly</code> over HTTPS/TLS directly from your browser using a short-lived, in-memory OAuth access token. It is processed solely client-side in your browser to overlay your personal busy blocks and auto-fill free scheduling slots, is never transmitted to, stored on, or shared with norn servers or any third parties, has zero persistent retention (discarded immediately when you click &quot;Clear&quot; or close the tab, with automatic token expiration), and is never used for advertising or AI/ML model training.
            </p>
          </div>
        </section>

        <section className="space-y-2.5 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s3Heading}</h2>
          <p>
            {c.s3Before}
            <code className="rounded bg-[#f4f5f2] px-1.5 py-0.5 text-[12px]">
              /api/calendar/fetch-ics
            </code>
            {c.s3After}
          </p>
        </section>

        <section className="space-y-2.5 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s4Heading}</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>{c.s4Item1Title}</strong>
              {c.s4Item1Before}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#17161b] underline underline-offset-2"
              >
                {c.s4Item1Link}
              </a>
              {c.s4Item1After}
            </li>
            <li>
              <strong>{c.s4Item2Title}</strong>
              {c.s4Item2Body}
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s5Heading}</h2>
          <p>
            {c.s5Before}
            <a
              href="mailto:lingmulongtai200@gmail.com"
              className="font-medium text-[#17161b] underline underline-offset-2"
            >
              lingmulongtai200@gmail.com
            </a>
            {c.s5Or}
            <a
              href="https://github.com/lingmulongtai/norn/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#17161b] underline underline-offset-2"
            >
              GitHub Issues
            </a>
            {c.s5After}
          </p>
        </section>
      </article>
    </main>
  );
}

export function TermsView({ onBack }: LegalPageProps) {
  const { locale, t } = useI18n();
  const c = TERMS_COPY[locale] ?? TERMS_COPY.en;

  return (
    <main className="mx-auto w-full max-w-[760px] px-4 pt-2 pb-16 sm:px-8 sm:pt-4">
      <div className="mb-5">
        <GlassButton type="button" onClick={onBack} className="text-[12.5px] font-medium">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>{t('legal.back')}</span>
        </GlassButton>
      </div>

      <article className="apple-group-card space-y-6 p-6 sm:p-8">
        <header className="border-b border-[var(--hairline)] pb-5">
          <div className="inline-flex items-center rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] font-medium text-[#5e605c]">
            Terms of Service
          </div>
          <h1 className="mt-3 text-[22px] font-bold tracking-[-0.025em] text-[#17161b]">
            {c.title}
          </h1>
          <p className="mt-1.5 text-[12.5px] text-[#8a8d87]">{c.updated}</p>
        </header>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s1Heading}</h2>
          <p>{c.s1Body}</p>
        </section>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s2Heading}</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            {c.s2Items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s3Heading}</h2>
          <p>{c.s3Body}</p>
        </section>

        <section className="space-y-2 text-[13.5px] leading-relaxed text-[#3f413e]">
          <h2 className="text-[15px] font-semibold text-[#17161b]">{c.s4Heading}</h2>
          <p>
            {c.s4Before}
            <a
              href="mailto:lingmulongtai200@gmail.com"
              className="font-medium text-[#17161b] underline underline-offset-2"
            >
              lingmulongtai200@gmail.com
            </a>
            {c.s4After}
          </p>
        </section>
      </article>
    </main>
  );
}
