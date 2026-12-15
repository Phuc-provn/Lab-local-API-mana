import type { Language } from '../i18n/translations';

export type GuideCategory = 'all' | 'getting-started' | 'coding' | 'scripts' | 'chat-help';

export type ProviderBadgeTag = 'all-providers' | 'claude' | 'openai' | 'gemini' | 'info';

export type ScenarioIconKey =
  | 'rocket'
  | 'code'
  | 'terminal'
  | 'sparkles'
  | 'cpu'
  | 'file-code'
  | 'image'
  | 'message'
  | 'shield-alert';

export interface GuideCopyField {
  label: Record<Language, string>;
  value: string;
  mono?: boolean;
  copyable?: boolean;
}

export interface GuideCodeBlock {
  title: Record<Language, string>;
  languageLabel: string;
  code: string;
}

export interface GuideCallout {
  tone: 'info' | 'warning' | 'tip';
  title: Record<Language, string>;
  body: Record<Language, string>;
}

export interface GuideVariant {
  id: string;
  label: Record<Language, string>;
  recommended?: boolean;
  summary?: Record<Language, string>;
  steps?: Record<Language, string[]>;
  fields?: GuideCopyField[];
  codeBlocks?: GuideCodeBlock[];
  callout?: GuideCallout;
}

export interface GuideErrorRow {
  code: string;
  meaning: Record<Language, string>;
  fix: Record<Language, string>;
}

export interface GuideScenario {
  id: string;
  number: string;
  category: Exclude<GuideCategory, 'all'>;
  icon: ScenarioIconKey;
  providerTag: ProviderBadgeTag;
  title: Record<Language, string>;
  subtitle: Record<Language, string>;
  intro: Record<Language, string>;
  steps?: Record<Language, string[]>;
  variants?: GuideVariant[];
  callout?: GuideCallout;
  errorTable?: GuideErrorRow[];
  securityRules?: Record<Language, string[]>;
}

export interface GuideUiStrings {
  configTitle: string;
  configSubtitle: string;
  serverUrlLabel: string;
  serverUrlHint: string;
  resetUrl: string;
  previewKeyLabel: string;
  previewKeyPlaceholder: string;
  previewKeyHint: string;
  quickActionsRequest: string;
  quickActionsTester: string;
  searchPlaceholder: string;
  expandAll: string;
  collapseAll: string;
  clickToExpandHint: string;
  noResults: string;
  recommendedBadge: string;
  tagAllProviders: string;
  tagClaude: string;
  tagOpenAI: string;
  tagGemini: string;
  tagInfo: string;
  stepsHeading: string;
  settingsHeading: string;
  errorColCode: string;
  errorColMeaning: string;
  errorColFix: string;
  securityHeading: string;
  overviewTitle: string;
  gatewayCardTitle: string;
  gatewayCardDesc: string;
  privacyCardTitle: string;
  privacyCardDesc: string;
  categories: Record<GuideCategory, string>;
}

export const GUIDE_UI: Record<Language, GuideUiStrings> = {
  en: {
    configTitle: 'Quick Snippet Customizer',
    configSubtitle:
      'Set your lab server URL (and optionally paste a key for local preview) to auto-fill every copyable snippet below. Nothing entered here is stored or transmitted.',
    serverUrlLabel: 'LabKey Gateway URL',
    serverUrlHint: 'Defaults to this server origin. Change to your lab LAN/domain URL if needed.',
    resetUrl: 'Reset',
    previewKeyLabel: 'Preview API Key (optional)',
    previewKeyPlaceholder: 'lab_sk_... (local browser preview only)',
    previewKeyHint: 'Stays only in your browser tab memory.',
    quickActionsRequest: 'Request API Key',
    quickActionsTester: 'Open Live API Tester',
    searchPlaceholder: 'Search scenario (e.g., Claude, Cursor, Antigravity, Python, Nano Banana, 402)...',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    clickToExpandHint: 'Select any scenario below to expand step-by-step instructions and copyable configs.',
    noResults: 'No guide scenarios match your filter.',
    recommendedBadge: 'Recommended',
    tagAllProviders: 'ChatGPT · Claude · Gemini',
    tagClaude: 'Anthropic Claude',
    tagOpenAI: 'OpenAI ChatGPT',
    tagGemini: 'Google Gemini',
    tagInfo: 'Reference',
    stepsHeading: 'Step-by-step setup',
    settingsHeading: 'Configuration values',
    errorColCode: 'HTTP Code',
    errorColMeaning: 'What happened',
    errorColFix: 'How to fix',
    securityHeading: 'Golden Security Rules for Lab Members',
    overviewTitle: 'How the Lab Self-Hosted AI Gateway Works',
    gatewayCardTitle: 'One Key Format (lab_sk_...) · All Official AI Providers',
    gatewayCardDesc:
      'Every lab key starts with lab_sk_. Simply set the Base URL to your LabKey Gateway and use standard SDKs or coding IDEs for ChatGPT, Claude, Gemini, and Nano Banana with automatic USD budget enforcement.',
    privacyCardTitle: 'Direct to Official Providers · Zero Third-Party Intermediary',
    privacyCardDesc:
      'Traffic goes strictly from our lab server directly to OpenAI, Anthropic, or Google. LabKey meters token counts and USD spend only — prompt and response contents are never stored in the database.',
    categories: {
      all: 'All Scenarios',
      'getting-started': 'Getting Started',
      coding: 'Coding & IDEs',
      scripts: 'Python & Image Gen',
      'chat-help': 'Chat UI & Troubleshooting',
    },
  },
  vi: {
    configTitle: 'Tùy chỉnh nhanh mã cấu hình',
    configSubtitle:
      'Nhập địa chỉ server Lab (và tùy chọn dán thử key) để tự động điền sẵn vào toàn bộ lệnh/code bên dưới. Dữ liệu chỉ nằm tạm trên trình duyệt, không lưu hay gửi đi đâu.',
    serverUrlLabel: 'Địa chỉ LabKey Gateway',
    serverUrlHint: 'Mặc định lấy theo địa chỉ hiện tại. Đổi sang IP/domain nội bộ của Lab nếu cần.',
    resetUrl: 'Mặc định',
    previewKeyLabel: 'Dán thử API Key (không bắt buộc)',
    previewKeyPlaceholder: 'lab_sk_... (chỉ để điền sẵn mẫu trên trình duyệt)',
    previewKeyHint: 'Chỉ tồn tại tạm trong tab này để bạn copy nhanh.',
    quickActionsRequest: 'Gửi yêu cầu cấp Key',
    quickActionsTester: 'Mở trình Test API',
    searchPlaceholder: 'Tìm trường hợp (VD: Claude, Cursor, Antigravity, Python, Nano Banana, lỗi 402)...',
    expandAll: 'Mở tất cả',
    collapseAll: 'Thu gọn tất cả',
    clickToExpandHint: 'Bấm vào trường hợp bạn muốn dùng bên dưới để xổ xuống hướng dẫn chi tiết và mã cấu hình copy ngay.',
    noResults: 'Không tìm thấy hướng dẫn phù hợp với từ khóa của bạn.',
    recommendedBadge: 'Khuyên dùng',
    tagAllProviders: 'ChatGPT · Claude · Gemini',
    tagClaude: 'Anthropic Claude',
    tagOpenAI: 'OpenAI ChatGPT',
    tagGemini: 'Google Gemini',
    tagInfo: 'Tham khảo',
    stepsHeading: 'Các bước thực hiện',
    settingsHeading: 'Thông số cấu hình',
    errorColCode: 'Mã lỗi HTTP',
    errorColMeaning: 'Nguyên nhân',
    errorColFix: 'Cách xử lý',
    securityHeading: '4 Nguyên tắc bảo mật bắt buộc cho thành viên Lab',
    overviewTitle: 'Cách hoạt động của hệ thống AI Gateway nội bộ',
    gatewayCardTitle: '1 chuẩn Key duy nhất (lab_sk_...) · Đủ các hãng AI chính chủ',
    gatewayCardDesc:
      'Mọi key của Lab đều bắt đầu bằng lab_sk_. Chỉ cần trỏ Base URL về LabKey Gateway là dùng được trực tiếp với ChatGPT, Claude, Gemini và Nano Banana kèm khóa trần USD tự động.',
    privacyCardTitle: 'Đi thẳng tới hãng gốc · Không qua trung gian thứ 3',
    privacyCardDesc:
      'Dữ liệu đi trực tiếp từ máy chủ Lab tới OpenAI, Anthropic hoặc Google. LabKey chỉ đọc số token để trừ ngân sách — tuyệt đối không lưu nội dung prompt hay câu trả lời.',
    categories: {
      all: 'Tất cả trường hợp',
      'getting-started': 'Bắt đầu nhanh',
      coding: 'Code trên IDE & CLI',
      scripts: 'Python & Tạo ảnh AI',
      'chat-help': 'Chat Web & Xử lý lỗi',
    },
  },
  'zh-TW': {
    configTitle: '快速範例參數設定',
    configSubtitle:
      '設定實驗室伺服器網址（亦可選填金鑰預覽），下方所有指令與程式碼範例將自動帶入。此處輸入僅暫存於瀏覽器分頁，不會儲存或傳送。',
    serverUrlLabel: 'LabKey Gateway 網址',
    serverUrlHint: '預設為目前伺服器網址；正式部署後請改為實驗室區域網路或網域位址。',
    resetUrl: '重設',
    previewKeyLabel: '預覽用 API 金鑰（選填）',
    previewKeyPlaceholder: 'lab_sk_...（僅供本機預覽）',
    previewKeyHint: '僅留存於目前瀏覽器記憶體中，方便一鍵複製。',
    quickActionsRequest: '申請新 API 金鑰',
    quickActionsTester: '前往即時測試工具',
    searchPlaceholder: '搜尋情境（例如：Claude、Cursor、Antigravity、Python、Nano Banana、402）...',
    expandAll: '全部展開',
    collapseAll: '全部收合',
    clickToExpandHint: '點選下方任一使用情境即可展開詳細步驟與一鍵複製設定。',
    noResults: '找不到符合條件的使用指南。',
    recommendedBadge: '推薦使用',
    tagAllProviders: 'ChatGPT · Claude · Gemini',
    tagClaude: 'Anthropic Claude',
    tagOpenAI: 'OpenAI ChatGPT',
    tagGemini: 'Google Gemini',
    tagInfo: '說明參考',
    stepsHeading: '操作步驟',
    settingsHeading: '設定參數',
    errorColCode: 'HTTP 狀態碼',
    errorColMeaning: '發生原因',
    errorColFix: '解決方式',
    securityHeading: '實驗室成員必守的 4 項金鑰安全原則',
    overviewTitle: '實驗室自架 AI 閘道運作方式',
    gatewayCardTitle: '統一金鑰格式（lab_sk_...）· 直連各大官方 AI 廠商',
    gatewayCardDesc:
      '所有實驗室金鑰皆以 lab_sk_ 開頭。只需將 Base URL 指向實驗室 LabKey Gateway，即可搭配標準 SDK 或 IDE 使用 ChatGPT、Claude、Gemini 與 Nano Banana 並自動控管 USD 額度。',
    privacyCardTitle: '直連官方 API · 不經第三方代理商',
    privacyCardDesc:
      '請求由實驗室主機直接傳送至 OpenAI、Anthropic 或 Google。LabKey 僅統計 Token 與花費金額，絕不記錄任何對話內容或程式碼。',
    categories: {
      all: '全部情境',
      'getting-started': '快速入門',
      coding: 'IDE 與終端機開發',
      scripts: 'Python 與圖片生成',
      'chat-help': '網頁聊天與疑難排解',
    },
  },
};

export function buildGuideScenarios(
  rawBaseUrl: string,
  rawPreviewKey: string
): GuideScenario[] {
  const baseUrl = (rawBaseUrl || 'http://localhost:5173').replace(/\/+$/, '');
  const trimmedKey = rawPreviewKey.trim();
  const gatewayKey = trimmedKey || 'lab_sk_YOUR_LAB_API_KEY';

  return [
    // 01. Getting Started
    {
      id: 'getting-started',
      number: '01',
      category: 'getting-started',
      icon: 'rocket',
      providerTag: 'all-providers',
      title: {
        en: 'Getting Started: Request, Copy & Verify Your API Key',
        vi: 'Bắt đầu: Cách xin cấp key, lưu key và kiểm tra hoạt động',
        'zh-TW': '快速入門：如何申請、保存並測試您的 API 金鑰',
      },
      subtitle: {
        en: 'First time in LabKey Console? Follow these 4 steps from requesting a budget to verifying 200 OK.',
        vi: 'Lần đầu vào LabKey Console? Xem quy trình 4 bước từ lúc gửi yêu cầu đến khi test thành công.',
        'zh-TW': '第一次使用 LabKey Console？了解從提出申請、核准複製到即時驗證的 4 個步驟。',
      },
      intro: {
        en: 'You do not need a personal credit card or separate provider account. Submit a budget request in LabKey Console; once your advisor or lab admin approves it, copy the key immediately.',
        vi: 'Bạn không cần thẻ tín dụng hay tài khoản trả phí riêng ở OpenAI/Anthropic/Google. Chỉ cần gửi yêu cầu hạn mức trên LabKey Console; khi sếp/Admin bấm duyệt, hệ thống sẽ tạo key cho bạn.',
        'zh-TW': '您無需綁定個人信用卡或另行購買廠商方案，只需於 LabKey Console 提出預算申請，待指導教授或管理員核准後即可取得專屬金鑰。',
      },
      steps: {
        en: [
          'Open "Key Requests" in the left menu and click "+ New Request".',
          'Pick the AI services you need (ChatGPT, Claude, Gemini, or Nano Banana), select a USD budget ($1, $5, $10, $20...), and briefly describe your project.',
          'Wait for Admin/Manager approval. Your plaintext key (lab_sk_...) is displayed ONLY ONCE — copy and save it in a password manager or local .env file.',
          'Go to "Usage Logs & Tester", paste your key, and send a quick test request to verify it returns 200 OK.',
        ],
        vi: [
          'Vào mục "Yêu cầu cấp Key" ở menu bên trái và bấm "+ Tạo yêu cầu mới".',
          'Chọn các dịch vụ AI cần dùng (ChatGPT, Claude, Gemini hoặc Nano Banana), chọn hạn mức USD ($1, $5, $10, $20...) và ghi ngắn gọn mục đích dự án.',
          'Chờ Sếp / Admin duyệt. Chuỗi key gốc (lab_sk_...) chỉ hiển thị ĐÚNG 1 LẦN DUY NHẤT — hãy copy và lưu vào file .env trên máy hoặc trình quản lý mật khẩu.',
          'Vào mục "Nhật ký & Kiểm thử", dán key và bấm thử gửi 1 request mẫu để chắc chắn key trả về 200 OK.',
        ],
        'zh-TW': [
          '點選左側選單的「金鑰申請佇列」，按下「+ 新增申請」。',
          '勾選所需的 AI 服務（ChatGPT、Claude、Gemini 或 Nano Banana）、挑選 USD 預算額度（$1、$5、$10、$20...）並簡述研究用途。',
          '等待管理員或主管核准。明文金鑰（lab_sk_...）僅會顯示「唯一一次」，請立即複製並妥善保存至本機 .env 檔案或密碼管理工具。',
          '前往「使用紀錄與測試」頁面貼上金鑰並發送測試請求，確認回傳 200 OK 即代表可用。',
        ],
      },
      callout: {
        tone: 'warning',
        title: {
          en: 'Important: API keys cannot be used to log into chatgpt.com or claude.ai',
          vi: 'Lưu ý quan trọng: Không dán API key vào trang web chatgpt.com hay claude.ai',
          'zh-TW': '重要提醒：API 金鑰無法用於登入 chatgpt.com 或 claude.ai 網頁版',
        },
        body: {
          en: 'Consumer chat subscriptions (ChatGPT Plus / Claude Pro) are separate from API keys. Use your lab_sk_... key inside coding IDEs (Cline, Roo Code, Cursor), CLIs (Claude Code, agy), Python scripts, or BYOK chat apps (Chatbox / Open WebUI).',
          vi: 'Trang chatgpt.com / claude.ai tính tiền theo gói thuê bao tháng, không có chỗ nhập API key. Hãy dán key lab_sk_... vào IDE lập trình (VS Code/Antigravity + Cline, Cursor), Terminal (Claude Code), code Python hoặc app Chatbox/Open WebUI.',
          'zh-TW': 'ChatGPT Plus／Claude Pro 網頁訂閱與 API 計費系統各自獨立。請將實驗室金鑰貼入開發工具（VS Code／Antigravity 搭配 Cline、Cursor）、終端機（Claude Code）、Python 程式或 Chatbox／Open WebUI 等支援自帶金鑰的應用程式。',
        },
      },
    },

    // 02. VS Code / Antigravity IDE (Cline / Roo Code)
    {
      id: 'vscode-cline-roocode',
      number: '02',
      category: 'coding',
      icon: 'code',
      providerTag: 'all-providers',
      title: {
        en: 'Code in VS Code / Antigravity IDE (Cline / Roo Code)',
        vi: 'Code AI ngay trong VS Code / Antigravity IDE (Cline / Roo Code)',
        'zh-TW': '在 VS Code / Antigravity IDE 中寫程式（Cline / Roo Code）',
      },
      subtitle: {
        en: 'Best all-around coding workflow for Claude, ChatGPT, and Gemini inside VS Code or Antigravity IDE.',
        vi: 'Cách phổ biến và mượt nhất để dùng key Claude, ChatGPT, Gemini khi lập trình trong VS Code hoặc Antigravity IDE.',
        'zh-TW': '在 VS Code 或 Antigravity IDE 內使用 Claude、ChatGPT 與 Gemini 協助開發的最佳方案。',
      },
      intro: {
        en: 'Both VS Code and Antigravity IDE support VS Code extensions. Install "Cline" or "Roo Code" from the Extensions Marketplace, then pick the provider tab below:',
        vi: 'Cả VS Code lẫn Antigravity IDE đều cài được extension Cline hoặc Roo Code (miễn phí). Cài xong extension trong mục Extensions, bạn chọn đúng tab theo hãng AI đã được cấp:',
        'zh-TW': 'VS Code 與 Antigravity IDE 皆相容標準擴充功能。請先至擴充商店安裝免費的「Cline」或「Roo Code」，接著依核發的 AI 廠商選擇下方分頁：',
      },
      variants: [
        {
          id: 'cline-claude',
          recommended: true,
          label: {
            en: 'Anthropic Claude',
            vi: 'Anthropic Claude',
            'zh-TW': 'Anthropic Claude',
          },
          steps: {
            en: [
              'Open Cline / Roo Code Settings (gear icon).',
              'Set API Provider = "Anthropic".',
              'Check "Use custom base URL" and paste the Claude Gateway URL below.',
              'Paste your lab_sk_... key into "Anthropic API Key", pick Claude Sonnet / Opus, and Save.',
            ],
            vi: [
              'Mở phần Cài đặt (hình bánh răng) của Cline / Roo Code.',
              'Chọn API Provider = "Anthropic".',
              'Tick chọn "Use custom base URL" rồi dán Claude Gateway URL bên dưới.',
              'Dán key lab_sk_... vào ô "Anthropic API Key", chọn model Claude Sonnet / Opus rồi bấm Save.',
            ],
            'zh-TW': [
              '開啟 Cline / Roo Code 右上角齒輪設定。',
              '將 API Provider 設為「Anthropic」。',
              '勾選「Use custom base URL」並貼上下方的 Claude 閘道網址。',
              '於「Anthropic API Key」貼入 lab_sk_... 金鑰，選擇 Claude Sonnet / Opus 後儲存。',
            ],
          },
          fields: [
            { label: { en: 'API Provider', vi: 'API Provider', 'zh-TW': 'API 供應商' }, value: 'Anthropic' },
            {
              label: { en: 'Custom Base URL', vi: 'Custom Base URL', 'zh-TW': '自訂 Base URL' },
              value: `${baseUrl}/api/v1/gateway/anthropic-claude`,
              mono: true,
              copyable: true,
            },
            {
              label: { en: 'API Key', vi: 'API Key', 'zh-TW': 'API 金鑰' },
              value: gatewayKey,
              mono: true,
              copyable: true,
            },
          ],
        },
        {
          id: 'cline-openai',
          label: {
            en: 'OpenAI ChatGPT',
            vi: 'OpenAI ChatGPT',
            'zh-TW': 'OpenAI ChatGPT',
          },
          steps: {
            en: [
              'Open Cline / Roo Code Settings.',
              'Set API Provider = "OpenAI Compatible".',
              'Paste the OpenAI Gateway URL (ending in /v1), your lab_sk_... key, and Model ID (e.g., gpt-4o or gpt-4.1).',
            ],
            vi: [
              'Mở phần Cài đặt của Cline / Roo Code.',
              'Chọn API Provider = "OpenAI Compatible".',
              'Dán OpenAI Gateway URL (có đuôi /v1), dán key lab_sk_... và nhập Model ID (VD: gpt-4o hoặc gpt-4.1).',
            ],
            'zh-TW': [
              '開啟 Cline / Roo Code 設定頁面。',
              '將 API Provider 設為「OpenAI Compatible」。',
              '貼上 OpenAI 閘道網址（結尾含 /v1）、lab_sk_... 金鑰與 Model ID（如 gpt-4o 或 gpt-4.1）。',
            ],
          },
          fields: [
            { label: { en: 'API Provider', vi: 'API Provider', 'zh-TW': 'API 供應商' }, value: 'OpenAI Compatible' },
            {
              label: { en: 'Base URL', vi: 'Base URL', 'zh-TW': 'Base URL' },
              value: `${baseUrl}/api/v1/gateway/openai-chatgpt/v1`,
              mono: true,
              copyable: true,
            },
            {
              label: { en: 'API Key', vi: 'API Key', 'zh-TW': 'API 金鑰' },
              value: gatewayKey,
              mono: true,
              copyable: true,
            },
            {
              label: { en: 'Model ID', vi: 'Model ID', 'zh-TW': '模型名稱' },
              value: 'gpt-4o',
              mono: true,
              copyable: true,
            },
          ],
        },
        {
          id: 'cline-gemini',
          label: {
            en: 'Google Gemini',
            vi: 'Google Gemini',
            'zh-TW': 'Google Gemini',
          },
          steps: {
            en: [
              'Open Cline / Roo Code Settings.',
              'Set API Provider = "Google Gemini".',
              'Check "Use custom base URL", paste the Gemini Gateway URL below, paste your lab_sk_... key, and select gemini-2.5-pro or gemini-2.5-flash.',
            ],
            vi: [
              'Mở phần Cài đặt của Cline / Roo Code.',
              'Chọn API Provider = "Google Gemini".',
              'Tick "Use custom base URL", dán Gemini Gateway URL bên dưới, dán key lab_sk_... và chọn gemini-2.5-pro hoặc gemini-2.5-flash.',
            ],
            'zh-TW': [
              '開啟 Cline / Roo Code 設定頁面。',
              '將 API Provider 設為「Google Gemini」。',
              '勾選「Use custom base URL」，貼上 Gemini 閘道網址與 lab_sk_... 金鑰，選擇 gemini-2.5-pro 或 gemini-2.5-flash。',
            ],
          },
          fields: [
            { label: { en: 'API Provider', vi: 'API Provider', 'zh-TW': 'API 供應商' }, value: 'Google Gemini' },
            {
              label: { en: 'Custom Base URL', vi: 'Custom Base URL', 'zh-TW': '自訂 Base URL' },
              value: `${baseUrl}/api/v1/gateway/google-gemini`,
              mono: true,
              copyable: true,
            },
            {
              label: { en: 'API Key', vi: 'API Key', 'zh-TW': 'API 金鑰' },
              value: gatewayKey,
              mono: true,
              copyable: true,
            },
          ],
        },
      ],
    },

    // 03. Claude Code CLI
    {
      id: 'claude-code-cli',
      number: '03',
      category: 'coding',
      icon: 'terminal',
      providerTag: 'claude',
      title: {
        en: 'Code in Claude Code CLI (Terminal / Antigravity Terminal)',
        vi: 'Chạy Claude Code CLI trong Terminal (Windows / macOS / Linux)',
        'zh-TW': '在終端機執行 Claude Code CLI（支援 Antigravity 內建終端機）',
      },
      subtitle: {
        en: 'Point Anthropic’s official Claude Code agent to your LabKey Claude Gateway key.',
        vi: 'Kết nối thẳng công cụ Claude Code chính chủ của Anthropic vào key Claude do Lab cấp.',
        'zh-TW': '將 Anthropic 官方 Claude Code 代理直接連線至實驗室核發的 Claude 閘道金鑰。',
      },
      intro: {
        en: 'Claude Code natively supports overriding the API endpoint via ANTHROPIC_BASE_URL. You can run it from any terminal, including the integrated terminal inside VS Code or Antigravity.',
        vi: 'Claude Code hỗ trợ sẵn biến môi trường ANTHROPIC_BASE_URL để trỏ qua server của Lab. Bạn có thể chạy trong PowerShell, Terminal macOS/Linux hoặc ngay trong Terminal của Antigravity.',
        'zh-TW': 'Claude Code 原生支援透過 ANTHROPIC_BASE_URL 指定自訂端點。您可在系統終端機、VS Code 或 Antigravity 內建終端機直接執行。',
      },
      variants: [
        {
          id: 'powershell',
          label: {
            en: 'Windows (PowerShell)',
            vi: 'Windows (PowerShell)',
            'zh-TW': 'Windows（PowerShell）',
          },
          steps: {
            en: [
              'Install Claude Code CLI once (requires Node.js 18+): npm install -g @anthropic-ai/claude-code',
              'In your project folder, set ANTHROPIC_BASE_URL and ANTHROPIC_API_KEY and launch claude.',
            ],
            vi: [
              'Cài Claude Code 1 lần duy nhất (cần Node.js 18+): npm install -g @anthropic-ai/claude-code',
              'Mở PowerShell tại thư mục dự án, chạy 3 dòng lệnh bên dưới để khởi động claude.',
            ],
            'zh-TW': [
              '首次使用請先安裝 Claude Code（需 Node.js 18+）：npm install -g @anthropic-ai/claude-code',
              '於專案資料夾開啟 PowerShell，執行下方指令設定環境變數並啟動 claude。',
            ],
          },
          codeBlocks: [
            {
              title: {
                en: 'Launch Claude Code with LabKey Gateway',
                vi: 'Chạy Claude Code với LabKey Gateway',
                'zh-TW': '使用 LabKey Gateway 啟動 Claude Code',
              },
              languageLabel: 'PowerShell',
              code: `$env:ANTHROPIC_BASE_URL = "${baseUrl}/api/v1/gateway/anthropic-claude"\n$env:ANTHROPIC_API_KEY = "${gatewayKey}"\nclaude`,
            },
          ],
        },
        {
          id: 'bash',
          label: {
            en: 'macOS / Linux (Bash / Zsh)',
            vi: 'macOS / Linux (Bash / Zsh)',
            'zh-TW': 'macOS / Linux（Bash / Zsh）',
          },
          codeBlocks: [
            {
              title: {
                en: 'Launch Claude Code with LabKey Gateway',
                vi: 'Chạy Claude Code với LabKey Gateway',
                'zh-TW': '使用 LabKey Gateway 啟動 Claude Code',
              },
              languageLabel: 'Bash / Zsh',
              code: `export ANTHROPIC_BASE_URL="${baseUrl}/api/v1/gateway/anthropic-claude"\nexport ANTHROPIC_API_KEY="${gatewayKey}"\nclaude`,
            },
          ],
        },
      ],
      callout: {
        tone: 'tip',
        title: {
          en: 'Make sure your key includes the "Anthropic — Claude" scope',
          vi: 'Đảm bảo key của bạn đã được cấp quyền "Anthropic — Claude"',
          'zh-TW': '請確認您的金鑰已包含「Anthropic — Claude」服務權限',
        },
        body: {
          en: 'If you receive 403 Forbidden, check the Allowed APIs column on the API Keys page to verify Anthropic Claude is attached to your key.',
          vi: 'Nếu bị lỗi 403 Forbidden, hãy kiểm tra cột Dịch vụ được phép trong trang API Keys xem key đã gắn dịch vụ Anthropic Claude chưa.',
          'zh-TW': '若出現 403 Forbidden，請至「API 金鑰」頁面確認該金鑰的授權範圍已勾選 Anthropic Claude。',
        },
      },
    },

    // 04. Cursor IDE
    {
      id: 'cursor-ide',
      number: '04',
      category: 'coding',
      icon: 'sparkles',
      providerTag: 'openai',
      title: {
        en: 'Use in Cursor IDE',
        vi: 'Cấu hình trong Cursor IDE',
        'zh-TW': '在 Cursor IDE 中設定使用',
      },
      subtitle: {
        en: 'Connect Cursor’s OpenAI Base URL override to your LabKey OpenAI Gateway key.',
        vi: 'Gắn key LabKey OpenAI Gateway vào mục Models của Cursor.',
        'zh-TW': '於 Cursor 的 Models 設定中覆寫 OpenAI Base URL 以連接實驗室閘道。',
      },
      intro: {
        en: 'Cursor allows overriding the OpenAI Base URL so API calls route through the LabKey Gateway directly to OpenAI.',
        vi: 'Cursor cho phép đổi OpenAI Base URL để định tuyến các câu lệnh Chat về LabKey Gateway.',
        'zh-TW': 'Cursor 支援覆寫 OpenAI Base URL，可將請求經由實驗室閘道直連 OpenAI。',
      },
      steps: {
        en: [
          'Open Cursor → Settings → Models → API Keys.',
          'Enable "OpenAI API Key" and paste your lab_sk_... key (scoped to OpenAI — ChatGPT).',
          'Enable "Override OpenAI Base URL" and paste the Gateway URL below, then click Verify.',
        ],
        vi: [
          'Mở Cursor → Settings → Models → API Keys.',
          'Bật mục "OpenAI API Key" rồi dán key lab_sk_... (đã cấp quyền OpenAI — ChatGPT).',
          'Bật "Override OpenAI Base URL", dán đường dẫn Gateway bên dưới rồi bấm Verify.',
        ],
        'zh-TW': [
          '開啟 Cursor → Settings → Models → API Keys。',
          '啟用「OpenAI API Key」並貼入已授權 OpenAI 的 lab_sk_... 金鑰。',
          '啟用「Override OpenAI Base URL」，貼上下方閘道網址後點擊 Verify。',
        ],
      },
      variants: [
        {
          id: 'cursor-gateway',
          label: {
            en: 'OpenAI Gateway Settings',
            vi: 'Thông số OpenAI Gateway',
            'zh-TW': 'OpenAI 閘道設定值',
          },
          fields: [
            {
              label: { en: 'Override OpenAI Base URL', vi: 'Override OpenAI Base URL', 'zh-TW': '覆寫 OpenAI Base URL' },
              value: `${baseUrl}/api/v1/gateway/openai-chatgpt/v1`,
              mono: true,
              copyable: true,
            },
            {
              label: { en: 'OpenAI API Key field', vi: 'Ô OpenAI API Key', 'zh-TW': 'OpenAI API Key 欄位' },
              value: gatewayKey,
              mono: true,
              copyable: true,
            },
          ],
        },
      ],
      callout: {
        tone: 'info',
        title: {
          en: 'Note on Cursor native features',
          vi: 'Lưu ý về các tính năng riêng của Cursor',
          'zh-TW': '關於 Cursor 原生功能的注意事項',
        },
        body: {
          en: 'Some Cursor-exclusive features (such as Tab Autocomplete) require a Cursor subscription and may not run on custom API keys. For full agentic coding with Claude, ChatGPT, or Gemini lab keys, Cline / Roo Code in VS Code (Scenario 02) or Claude Code CLI (Scenario 03) works without restrictions.',
          vi: 'Một số tính năng độc quyền của Cursor (như Tab Autocomplete) cần gói Cursor Pro riêng. Nếu muốn AI Agent tự sửa nhiều file bằng key Claude / ChatGPT / Gemini của Lab, nên dùng Cline / Roo Code (Trường hợp 02) hoặc Claude Code CLI (Trường hợp 03).',
          'zh-TW': '部分 Cursor 專屬功能（如 Tab 自動補全）仍需 Cursor 訂閱方案。若希望完整透過實驗室 Claude／ChatGPT／Gemini 金鑰驅動多檔自動化編輯，建議使用 VS Code 搭配 Cline／Roo Code（情境 02）或 Claude Code CLI（情境 03）。',
        },
      },
    },

    // 05. Google Antigravity
    {
      id: 'google-antigravity',
      number: '05',
      category: 'coding',
      icon: 'cpu',
      providerTag: 'gemini',
      title: {
        en: 'Use with Google Antigravity (CLI vs Desktop App / IDE)',
        vi: 'Dùng với Google Antigravity (CLI vs Desktop App / IDE)',
        'zh-TW': '搭配 Google Antigravity 使用（CLI 與桌面版 / IDE 差異）',
      },
      subtitle: {
        en: 'Route Antigravity CLI (agy) to LabKey Gemini Gateway, or use Claude/GPT keys inside Antigravity IDE/Terminal.',
        vi: 'Trỏ Antigravity CLI (agy) về Gemini Gateway của Lab, và lưu ý giới hạn của Antigravity Desktop App.',
        'zh-TW': '將 Antigravity CLI（agy）導向實驗室 Gemini 閘道，並了解桌面版 App 的金鑰限制。',
      },
      intro: {
        en: 'Antigravity surfaces handle custom API keys differently. Pick the surface you are using below:',
        vi: 'Tùy bạn đang dùng Antigravity CLI, Antigravity IDE hay Antigravity Desktop App mà cách gắn key sẽ khác nhau:',
        'zh-TW': '不同版本的 Google Antigravity 對自訂 API 金鑰的支援程度不同，請依您使用的介面選擇下方分頁：',
      },
      variants: [
        {
          id: 'agy-cli',
          recommended: true,
          label: {
            en: 'Antigravity CLI (agy) — Gemini Gateway',
            vi: 'Antigravity CLI (agy) — dùng key Gemini của Lab',
            'zh-TW': 'Antigravity CLI（agy）— 連線實驗室 Gemini 閘道',
          },
          summary: {
            en: 'Antigravity CLI supports custom Gemini-compatible endpoints via GOOGLE_GEMINI_BASE_URL.',
            vi: 'Antigravity CLI hỗ trợ đổi endpoint bằng biến GOOGLE_GEMINI_BASE_URL để chạy qua LabKey Gemini Gateway.',
            'zh-TW': 'Antigravity CLI 支援透過環境變數 GOOGLE_GEMINI_BASE_URL 指向實驗室 Gemini 閘道端點。',
          },
          steps: {
            en: [
              'Open ~/.gemini/antigravity-cli/settings.json and set "modelProvider": "gemini".',
              'Export GEMINI_API_KEY (your lab_sk_... key scoped to Google Gemini) and GOOGLE_GEMINI_BASE_URL.',
              'Run agy in your terminal — requests will be metered through LabKey.',
            ],
            vi: [
              'Mở file ~/.gemini/antigravity-cli/settings.json và thêm "modelProvider": "gemini".',
              'Khai báo 2 biến GEMINI_API_KEY (key lab_sk_... có quyền Google Gemini) và GOOGLE_GEMINI_BASE_URL.',
              'Gõ agy để chạy — toàn bộ lượng token sẽ tự động tính vào hạn mức key của bạn trên LabKey.',
            ],
            'zh-TW': [
              '開啟 ~/.gemini/antigravity-cli/settings.json 並設定 "modelProvider": "gemini"。',
              '設定環境變數 GEMINI_API_KEY（已授權 Google Gemini 的 lab_sk_... 金鑰）與 GOOGLE_GEMINI_BASE_URL。',
              '在終端機執行 agy，所有請求皆會經由 LabKey 計量並受預算保護。',
            ],
          },
          codeBlocks: [
            {
              title: {
                en: '1. ~/.gemini/antigravity-cli/settings.json',
                vi: '1. Nội dung file ~/.gemini/antigravity-cli/settings.json',
                'zh-TW': '1. ~/.gemini/antigravity-cli/settings.json 設定檔',
              },
              languageLabel: 'JSON',
              code: `{\n  "modelProvider": "gemini"\n}`,
            },
            {
              title: {
                en: '2. PowerShell (Windows)',
                vi: '2. Chạy trên Windows (PowerShell)',
                'zh-TW': '2. Windows PowerShell 啟動指令',
              },
              languageLabel: 'PowerShell',
              code: `$env:GEMINI_API_KEY = "${gatewayKey}"\n$env:GOOGLE_GEMINI_BASE_URL = "${baseUrl}/api/v1/gateway/google-gemini"\nagy`,
            },
            {
              title: {
                en: '2. Bash / Zsh (macOS / Linux)',
                vi: '2. Chạy trên macOS / Linux (Bash / Zsh)',
                'zh-TW': '2. macOS / Linux 啟動指令',
              },
              languageLabel: 'Bash / Zsh',
              code: `export GEMINI_API_KEY="${gatewayKey}"\nexport GOOGLE_GEMINI_BASE_URL="${baseUrl}/api/v1/gateway/google-gemini"\nagy`,
            },
          ],
        },
        {
          id: 'agy-desktop',
          label: {
            en: 'Antigravity Desktop App & Antigravity IDE',
            vi: 'Antigravity Desktop App & Antigravity IDE',
            'zh-TW': 'Antigravity 桌面版 App 與 Antigravity IDE',
          },
          steps: {
            en: [
              'Antigravity Desktop App (Settings → Models → API Keys) only accepts direct Google AI Studio keys — it does NOT support custom gateway Base URLs, Claude keys, or OpenAI keys.',
              'To use LabKey Claude / ChatGPT / Gemini keys inside Antigravity IDE: install the Cline or Roo Code extension (see Scenario 02).',
              'To use LabKey Claude keys inside Antigravity Desktop App: open the integrated Terminal and run Claude Code CLI (see Scenario 03).',
            ],
            vi: [
              'Antigravity Desktop App (Settings → Models → API Keys) hiện chỉ nhận Gemini API key trực tiếp từ Google AI Studio, KHÔNG cho đổi Base URL sang LabKey và KHÔNG nhận key Claude / ChatGPT.',
              'Muốn dùng key Claude / ChatGPT / Gemini trong Antigravity IDE: cài thêm extension Cline hoặc Roo Code (xem Trường hợp 02).',
              'Muốn dùng key Claude ngay trong Antigravity Desktop App: mở Terminal tích hợp và chạy Claude Code CLI (xem Trường hợp 03).',
            ],
            'zh-TW': [
              'Antigravity 桌面版 App（設定 → 模型 → API 金鑰）僅接受直接向 Google AI Studio 申請的個人 Gemini 金鑰，不支援自訂閘道 Base URL，也不支援 Claude 或 OpenAI 金鑰。',
              '若想在 Antigravity IDE 中使用實驗室的 Claude／ChatGPT／Gemini 金鑰：請安裝 Cline 或 Roo Code 擴充套件（參閱情境 02）。',
              '若想在 Antigravity 桌面版 App 中使用實驗室 Claude 金鑰：請開啟內建終端機執行 Claude Code CLI（參閱情境 03）。',
            ],
          },
        },
      ],
    },

    // 06. Python & Research Scripts
    {
      id: 'python-research',
      number: '06',
      category: 'scripts',
      icon: 'file-code',
      providerTag: 'all-providers',
      title: {
        en: 'Call from Python & Research Notebooks (OpenAI / Claude / Gemini)',
        vi: 'Gọi API trong code Python / Jupyter Notebook (OpenAI, Claude, Gemini)',
        'zh-TW': '在 Python 程式與研究 Notebook 呼叫 API（OpenAI / Claude / Gemini）',
      },
      subtitle: {
        en: 'Drop-in official SDK snippets — change only base_url and api_key to route through LabKey.',
        vi: 'Dùng đúng thư viện SDK chính chủ — chỉ cần đổi 2 dòng base_url và api_key là chạy qua LabKey.',
        'zh-TW': '沿用各廠商官方 SDK，只需修改 base_url 與 api_key 兩行參數即可串接實驗室金鑰。',
      },
      intro: {
        en: 'LabKey accepts standard SDK headers automatically (Authorization: Bearer, X-API-Key, x-goog-api-key). Choose your provider below:',
        vi: 'LabKey Gateway tự động nhận các chuẩn header của SDK chính chủ (Authorization: Bearer, X-API-Key, x-goog-api-key). Chọn hãng AI bạn cần code:',
        'zh-TW': 'LabKey Gateway 自動相容各官方 SDK 的驗證標頭（Authorization: Bearer、X-API-Key、x-goog-api-key），請選擇目標供應商：',
      },
      variants: [
        {
          id: 'py-openai',
          label: {
            en: 'OpenAI / ChatGPT',
            vi: 'OpenAI / ChatGPT',
            'zh-TW': 'OpenAI / ChatGPT',
          },
          codeBlocks: [
            {
              title: {
                en: 'Install SDK: pip install openai',
                vi: 'Cài thư viện: pip install openai',
                'zh-TW': '安裝套件：pip install openai',
              },
              languageLabel: 'Python',
              code: `from openai import OpenAI\n\nclient = OpenAI(\n    api_key="${gatewayKey}",\n    base_url="${baseUrl}/api/v1/gateway/openai-chatgpt/v1",\n)\n\nres = client.chat.completions.create(\n    model="gpt-4o-mini",\n    messages=[{"role": "user", "content": "Summarize transformer attention in 2 sentences."}],\n)\nprint(res.choices[0].message.content)`,
            },
          ],
        },
        {
          id: 'py-anthropic',
          label: {
            en: 'Anthropic Claude',
            vi: 'Anthropic Claude',
            'zh-TW': 'Anthropic Claude',
          },
          codeBlocks: [
            {
              title: {
                en: 'Install SDK: pip install anthropic',
                vi: 'Cài thư viện: pip install anthropic',
                'zh-TW': '安裝套件：pip install anthropic',
              },
              languageLabel: 'Python',
              code: `from anthropic import Anthropic\n\nclient = Anthropic(\n    api_key="${gatewayKey}",\n    base_url="${baseUrl}/api/v1/gateway/anthropic-claude",\n)\n\nmsg = client.messages.create(\n    model="claude-3-5-haiku-latest",\n    max_tokens=256,\n    messages=[{"role": "user", "content": "Explain LoRA fine-tuning briefly."}],\n)\nprint(msg.content[0].text)`,
            },
          ],
        },
        {
          id: 'py-gemini',
          label: {
            en: 'Google Gemini',
            vi: 'Google Gemini',
            'zh-TW': 'Google Gemini',
          },
          codeBlocks: [
            {
              title: {
                en: 'Install SDK: pip install google-genai',
                vi: 'Cài thư viện: pip install google-genai',
                'zh-TW': '安裝套件：pip install google-genai',
              },
              languageLabel: 'Python',
              code: `from google import genai\nfrom google.genai import types\n\nclient = genai.Client(\n    api_key="${gatewayKey}",\n    http_options=types.HttpOptions(\n        base_url="${baseUrl}/api/v1/gateway/google-gemini"\n    ),\n)\n\nres = client.models.generate_content(\n    model="gemini-2.5-flash",\n    contents="Explain batch normalization in 2 sentences.",\n)\nprint(res.text)`,
            },
          ],
        },
      ],
    },

    // 07. Image Generation (Nano Banana & OpenAI Images)
    {
      id: 'image-generation',
      number: '07',
      category: 'scripts',
      icon: 'image',
      providerTag: 'gemini',
      title: {
        en: 'Generate Images with Nano Banana & OpenAI (gpt-image-1)',
        vi: 'Tạo ảnh bằng Google Nano Banana & OpenAI Images (gpt-image-1)',
        'zh-TW': '使用 Google Nano Banana 與 OpenAI（gpt-image-1）生成圖片',
      },
      subtitle: {
        en: 'Call Google Nano Banana or OpenAI Images API through LabKey Gateway and save PNG files directly.',
        vi: 'Gọi model tạo ảnh Nano Banana hoặc OpenAI (gpt-image-1 / dall-e-3) qua LabKey Gateway và tự lưu ảnh PNG.',
        'zh-TW': '透過 LabKey Gateway 呼叫 Nano Banana 或 OpenAI 圖片模型並自動儲存 PNG 檔。',
      },
      intro: {
        en: 'LabKey automatically counts generated images and deducts cost against your USD budget. Choose Google Nano Banana or OpenAI Images below:',
        vi: 'LabKey tự động đếm số ảnh tạo ra và trừ vào hạn mức USD của key. Chọn Google Nano Banana hoặc OpenAI Images bên dưới:',
        'zh-TW': 'LabKey 會自動統計生成張數並計入您的 USD 額度，請選擇 Google Nano Banana 或 OpenAI Images：',
      },
      variants: [
        {
          id: 'banana-python',
          recommended: true,
          label: {
            en: 'Google Nano Banana (Python)',
            vi: 'Google Nano Banana (Python)',
            'zh-TW': 'Google Nano Banana（Python）',
          },
          codeBlocks: [
            {
              title: {
                en: 'Generate and save an image via Nano Banana Gateway',
                vi: 'Tạo và lưu ảnh qua Nano Banana Gateway',
                'zh-TW': '透過 Nano Banana 閘道生成並儲存圖片',
              },
              languageLabel: 'Python',
              code: `import base64\nimport requests\n\nurl = "${baseUrl}/api/v1/gateway/nano-banana/v1beta/models/gemini-2.5-flash-image:generateContent"\nheaders = {\n    "X-API-Key": "${gatewayKey}",\n    "Content-Type": "application/json",\n}\npayload = {\n    "contents": [{"parts": [{"text": "A clean scientific diagram of a robotic arm in an academic lab, minimalist flat vector style"}]}],\n    "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},\n}\n\nresp = requests.post(url, headers=headers, json=payload, timeout=90)\nresp.raise_for_status()\ndata = resp.json()\n\nfor part in data["candidates"][0]["content"]["parts"]:\n    if "inlineData" in part:\n        img_bytes = base64.b64decode(part["inlineData"]["data"])\n        with open("output.png", "wb") as f:\n            f.write(img_bytes)\n        print("Saved output.png")`,
            },
          ],
        },
        {
          id: 'openai-image-python',
          label: {
            en: 'OpenAI gpt-image-1 / dall-e-3 (Python)',
            vi: 'OpenAI gpt-image-1 / dall-e-3 (Python)',
            'zh-TW': 'OpenAI gpt-image-1 / dall-e-3（Python）',
          },
          codeBlocks: [
            {
              title: {
                en: 'Generate and save an image using your OpenAI ChatGPT key',
                vi: 'Tạo ảnh bằng chính key OpenAI ChatGPT của bạn (pip install openai)',
                'zh-TW': '使用同一組 OpenAI ChatGPT 金鑰生成圖片（pip install openai）',
              },
              languageLabel: 'Python',
              code: `import base64\nfrom openai import OpenAI\n\nclient = OpenAI(\n    api_key="${gatewayKey}",\n    base_url="${baseUrl}/api/v1/gateway/openai-chatgpt/v1",\n)\n\nres = client.images.generate(\n    model="gpt-image-1",  # or "dall-e-3"\n    prompt="A clean flat-vector diagram of a robotics research lab",\n    size="1024x1024",\n)\n\nwith open("output.png", "wb") as f:\n    f.write(base64.b64decode(res.data[0].b64_json))\nprint("Saved output.png")`,
            },
          ],
        },
        {
          id: 'banana-curl',
          label: {
            en: 'Nano Banana (cURL)',
            vi: 'Nano Banana (cURL)',
            'zh-TW': 'Nano Banana（cURL）',
          },
          codeBlocks: [
            {
              title: {
                en: 'Quick test from terminal',
                vi: 'Kiểm tra nhanh từ dòng lệnh',
                'zh-TW': '由終端機快速測試',
              },
              languageLabel: 'cURL',
              code: `curl -X POST "${baseUrl}/api/v1/gateway/nano-banana/v1beta/models/gemini-2.5-flash-image:generateContent" \\\n  -H "X-API-Key: ${gatewayKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"contents":[{"parts":[{"text":"Minimalist lab logo icon"}]}],"generationConfig":{"responseModalities":["TEXT","IMAGE"]}}'`,
            },
          ],
        },
      ],
    },

    // 08. Chat Web / Desktop UI for Non-Coders
    {
      id: 'chat-ui-apps',
      number: '08',
      category: 'chat-help',
      icon: 'message',
      providerTag: 'all-providers',
      title: {
        en: 'Use as a ChatGPT-like Chat App (Chatbox / Open WebUI)',
        vi: 'Dùng giao diện Chat giống ChatGPT cho người không code (Chatbox / Open WebUI)',
        'zh-TW': '免寫程式：在類似 ChatGPT 的聊天軟體中使用（Chatbox / Open WebUI）',
      },
      subtitle: {
        en: 'Want a clean chat window for reading papers, translating, or generating images without touching code?',
        vi: 'Dành cho thành viên chỉ cần khung chat để dịch tài liệu, đọc paper, tạo ảnh mà không cần biết lập trình.',
        'zh-TW': '適合需要閱讀論文、翻譯或撰寫報告的成員，免寫程式即可擁有完整對話介面。',
      },
      intro: {
        en: 'Instead of chatgpt.com or claude.ai (which require monthly subscriptions), install a free BYOK client such as Chatbox (desktop/mobile) or connect to a lab-hosted Open WebUI.',
        vi: 'Thay vì chatgpt.com hay claude.ai (không hỗ trợ dán API key), bạn chỉ cần cài ứng dụng miễn phí như Chatbox trên máy tính/điện thoại, hoặc mở trang Open WebUI nội bộ nếu Lab có triển khai.',
        'zh-TW': '由於 chatgpt.com 與 claude.ai 官方網頁不支援 API 金鑰，您可以安裝免費的 Chatbox 桌面／手機軟體，或使用實驗室架設的 Open WebUI 來聊天。',
      },
      variants: [
        {
          id: 'chatbox-app',
          recommended: true,
          label: {
            en: 'Chatbox App (Windows / macOS / Mobile)',
            vi: 'Chatbox App (Windows / macOS / Điện thoại)',
            'zh-TW': 'Chatbox 應用程式（Windows / macOS / 手機）',
          },
          steps: {
            en: [
              'Download Chatbox from chatboxai.app and open Settings → Model Provider.',
              'For ChatGPT: choose "OpenAI API" (or Custom OpenAI Compatible), set API Host to the OpenAI Gateway URL below, paste lab_sk_..., and choose gpt-4o / gpt-4o-mini.',
              'For Claude: choose "Claude API", set API Host to the Claude Gateway URL below, and paste your lab_sk_... key.',
              'For Gemini: choose "Google Gemini", set API Host to the Gemini Gateway URL below, and paste your lab_sk_... key.',
            ],
            vi: [
              'Tải ứng dụng Chatbox miễn phí tại chatboxai.app, sau đó mở Settings → Model Provider.',
              'Dùng ChatGPT: chọn "OpenAI API" (hoặc OpenAI Compatible), nhập API Host là OpenAI Gateway URL bên dưới, dán key lab_sk_... và chọn gpt-4o / gpt-4o-mini.',
              'Dùng Claude: chọn "Claude API", nhập API Host là Claude Gateway URL bên dưới và dán key lab_sk_....',
              'Dùng Gemini: chọn "Google Gemini", nhập API Host là Gemini Gateway URL bên dưới và dán key lab_sk_....',
            ],
            'zh-TW': [
              '至 chatboxai.app 下載免費的 Chatbox，開啟「設定 → 模型供應商」。',
              '使用 ChatGPT：選擇「OpenAI API」，將 API Host 設為下方 OpenAI 閘道網址，貼入 lab_sk_... 並挑選 gpt-4o / gpt-4o-mini。',
              '使用 Claude：選擇「Claude API」，將 API Host 設為下方 Claude 閘道網址並貼入 lab_sk_...。',
              '使用 Gemini：選擇「Google Gemini」，將 API Host 設為下方 Gemini 閘道網址並貼入 lab_sk_...。',
            ],
          },
          fields: [
            {
              label: { en: 'OpenAI ChatGPT Host', vi: 'API Host cho ChatGPT', 'zh-TW': 'ChatGPT 閘道網址' },
              value: `${baseUrl}/api/v1/gateway/openai-chatgpt/v1`,
              mono: true,
              copyable: true,
            },
            {
              label: { en: 'Anthropic Claude Host', vi: 'API Host cho Claude', 'zh-TW': 'Claude 閘道網址' },
              value: `${baseUrl}/api/v1/gateway/anthropic-claude`,
              mono: true,
              copyable: true,
            },
            {
              label: { en: 'Google Gemini Host', vi: 'API Host cho Gemini', 'zh-TW': 'Gemini 閘道網址' },
              value: `${baseUrl}/api/v1/gateway/google-gemini`,
              mono: true,
              copyable: true,
            },
          ],
        },
        {
          id: 'open-webui',
          label: {
            en: 'Open WebUI (Lab Self-hosted)',
            vi: 'Open WebUI (Cài nội bộ cho Lab)',
            'zh-TW': 'Open WebUI（實驗室自架網頁版）',
          },
          steps: {
            en: [
              'In Open WebUI → Settings → Connections → OpenAI API, click "+ Add Connection".',
              'Set URL to your Lab OpenAI Gateway URL (ending in /v1), paste your lab_sk_... key, and click Save.',
            ],
            vi: [
              'Trong Open WebUI → Settings → Connections → OpenAI API, bấm "+ Add Connection".',
              'Nhập URL là đường dẫn OpenAI Gateway của Lab (đuôi /v1), dán key lab_sk_... và bấm Save.',
            ],
            'zh-TW': [
              '在 Open WebUI 中前往「設定 → 連線 → OpenAI API」，點選「+ 新增連線」。',
              '網址填入實驗室 OpenAI 閘道網址（結尾含 /v1），貼入 lab_sk_... 金鑰並儲存。',
            ],
          },
        },
      ],
    },

    // 09. Troubleshooting, Error Codes & Security Rules
    {
      id: 'troubleshooting-security',
      number: '09',
      category: 'chat-help',
      icon: 'shield-alert',
      providerTag: 'info',
      title: {
        en: 'Common Error Codes, Budget Caps & Security Rules',
        vi: 'Xử lý các mã lỗi thường gặp (401, 402, 403, 429) & Quy tắc bảo mật',
        'zh-TW': '常見錯誤代碼排除（401、402、403、429）與安全守則',
      },
      subtitle: {
        en: 'Hit an error when calling the API? Check this quick reference table and the 4 lab security rules.',
        vi: 'Gặp lỗi khi gọi API hoặc hết tiền hạn mức? Tra bảng dưới đây để biết cách xử lý ngay.',
        'zh-TW': '呼叫 API 發生錯誤或預算用罄？請對照下方代碼表快速排除，並遵守實驗室安全規範。',
      },
      intro: {
        en: 'Every API call through LabKey Gateway logs only metadata (status code, model name, token counts, and USD cost — never prompt/response content) in the Usage Logs page so you can debug issues immediately.',
        vi: 'Mọi lời gọi qua LabKey Gateway chỉ ghi metadata (mã lỗi, tên model, số token và chi phí USD — không lưu nội dung chat) tại trang "Nhật ký & Kiểm thử" để bạn tự kiểm tra nhanh.',
        'zh-TW': '所有經由 LabKey Gateway 的呼叫僅會於「使用紀錄與測試」頁記錄中繼資料（狀態碼、模型名稱、Token 數與 USD 費用，絕不記錄對話內容），方便即時除錯。',
      },
      errorTable: [
        {
          code: '401 Unauthorized',
          meaning: {
            en: 'Key is invalid, misspelled, disabled, or expired.',
            vi: 'Sai chuỗi key, copy thiếu ký tự, key đã bị tắt hoặc hết hạn.',
            'zh-TW': '金鑰錯誤、複製不完整、已停用或已過期。',
          },
          fix: {
            en: 'Verify you sent the full lab_sk_... key (no extra spaces) and check key status on the API Keys page.',
            vi: 'Kiểm tra lại xem có dư khoảng trắng không và xem trạng thái Active trong trang API Keys.',
            'zh-TW': '請確認金鑰無多餘空白，並至「API 金鑰」頁面確認狀態為啟用中。',
          },
        },
        {
          code: '402 Payment Required',
          meaning: {
            en: 'Your key’s USD budget cap (or the lab monthly cap) has been reached.',
            vi: 'Key của bạn đã dùng hết hạn mức USD được cấp (hoặc hết trần ngân sách tháng của cả Lab).',
            'zh-TW': '此金鑰的 USD 預算額度（或實驗室每月總上限）已用罄。',
          },
          fix: {
            en: 'Ask your Admin/Manager to Top Up your key’s budget, or submit a new request in Key Requests.',
            vi: 'Nhờ Admin/Manager bấm "Nạp thêm tiền (Top Up)" cho key hoặc gửi yêu cầu mới ở mục Yêu cầu cấp Key.',
            'zh-TW': '請聯繫管理員或主管為此金鑰「加值額度（Top Up）」，或於金鑰申請佇列提出新申請。',
          },
        },
        {
          code: '403 Forbidden',
          meaning: {
            en: 'Your key does not have permission for the AI service you called (e.g., Gemini key calling Claude).',
            vi: 'Key này không được cấp quyền gọi hãng AI đó (VD: key chỉ cấp Gemini nhưng gọi sang Claude).',
            'zh-TW': '此金鑰未被授權存取所呼叫的 AI 服務（例如僅授權 Gemini 的金鑰呼叫 Claude）。',
          },
          fix: {
            en: 'Check the URL slug matches your key’s Allowed APIs, or request a key for the right provider.',
            vi: 'Kiểm tra lại đường dẫn Gateway đúng dịch vụ đã cấp, hoặc xin key có quyền dịch vụ tương ứng.',
            'zh-TW': '請核對閘道網址是否符合授權服務，或重新申請對應供應商的金鑰。',
          },
        },
        {
          code: '429 Too Many Requests',
          meaning: {
            en: 'Exceeded your key’s requests-per-minute (RPM) limit or upstream provider quota.',
            vi: 'Vượt quá giới hạn số lượt gọi/phút (RPM) của key hoặc chạm hạn mức từ hãng AI.',
            'zh-TW': '超過金鑰每分鐘請求速率限制（RPM）或觸及上游廠商額度上限。',
          },
          fix: {
            en: 'Wait for the Retry-After interval, add backoff in batch loops, or ask Admin to raise RPM.',
            vi: 'Chờ vài chục giây rồi thử lại, thêm sleep/backoff trong vòng lặp code, hoặc nhờ Admin nâng giới hạn RPM.',
            'zh-TW': '請依 Retry-After 秒數稍候再試、於批次迴圈加入延遲，或請管理員調高 RPM 上限。',
          },
        },
        {
          code: '502 / 503 Gateway Error',
          meaning: {
            en: 'Upstream provider master key is not configured in Vault yet, or upstream API is temporarily down.',
            vi: 'Admin chưa nhập Master Key của hãng đó trong Két sắt (Danh mục API Lab), hoặc server hãng AI đang lỗi.',
            'zh-TW': '管理員尚未於服務密鑰庫設定該供應商的主金鑰，或上游 AI 伺服器暫時無回應。',
          },
          fix: {
            en: 'Notify a Lab Admin to verify the provider’s Vault configuration in "AI API Providers".',
            vi: 'Báo Admin kiểm tra lại mục "Danh mục API Lab" và bấm nút "Kiểm tra kết nối".',
            'zh-TW': '請通知管理員至「實驗室 API 服務」確認密鑰庫設定並測試上游連線。',
          },
        },
      ],
      securityRules: {
        en: [
          'NEVER commit API keys to GitHub, GitLab, or public Jupyter notebooks — always load from a .gitignore’d .env file.',
          'NEVER share your personal lab key with teammates; each member must have their own key so spending and audit trails stay accurate.',
          'If a key is accidentally leaked (screenshot, chat log, git push), immediately disable or revoke it in "API Keys" and inform an Admin.',
          'For batch research scripts, always test with 2–3 samples and a small model (e.g., gemini-2.5-flash, gpt-4o-mini) before running on the full dataset.',
        ],
        vi: [
          'TUYỆT ĐỐI KHÔNG đẩy (push) API key lên GitHub, GitLab hay file notebook công khai — luôn để key trong file .env đã ghi vào .gitignore.',
          'KHÔNG dùng chung key với người khác trong Lab; mỗi thành viên nên xin key riêng để thống kê ngân sách và nhật ký sử dụng minh bạch.',
          'Nếu lỡ làm lộ key (chụp ảnh màn hình, gửi nhầm nhóm chat, push nhầm code), vào ngay trang "API Keys" bấm Tắt/Thu hồi và báo Admin.',
          'Khi chạy script xử lý dữ liệu hàng loạt, luôn test trước 2–3 mẫu với model nhẹ (gemini-2.5-flash, gpt-4o-mini) để ước lượng chi phí trước khi chạy toàn bộ dataset.',
        ],
        'zh-TW': [
          '絕對禁止將 API 金鑰上傳至 GitHub、GitLab 或公開 Notebook — 請務必存放於已加入 .gitignore 的 .env 檔案。',
          '請勿與其他成員共用金鑰；每位成員應各自申請專屬金鑰，以確保預算統計與稽核紀錄準確無誤。',
          '若金鑰不慎外洩（例如截圖曝光、誤傳群組或誤推版本庫），請立即至「API 金鑰」頁面停用／撤銷並通報管理員。',
          '執行大量資料批次腳本前，請先以 2～3 筆樣本搭配輕量模型（如 gemini-2.5-flash、gpt-4o-mini）測試並估算費用，確認無誤再跑完整資料集。',
        ],
      },
    },
  ];
}
