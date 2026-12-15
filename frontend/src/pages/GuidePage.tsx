import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Cpu,
  FileCode2,
  FlaskConical,
  Image as ImageIcon,
  Inbox,
  Info,
  KeyRound,
  Lightbulb,
  MessageSquare,
  Rocket,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { API_BASE_URL } from '../lib/api';
import {
  buildGuideScenarios,
  GUIDE_UI,
  type GuideCallout,
  type GuideCategory,
  type GuideCodeBlock,
  type GuideCopyField,
  type GuideScenario,
  type ProviderBadgeTag,
  type ScenarioIconKey,
} from '../data/apiGuideContent';

const CATEGORY_ORDER: GuideCategory[] = [
  'all',
  'getting-started',
  'coding',
  'scripts',
  'chat-help',
];

const SCENARIO_ICONS: Record<ScenarioIconKey, React.ComponentType<{ className?: string }>> = {
  rocket: Rocket,
  code: Code2,
  terminal: Terminal,
  sparkles: Sparkles,
  cpu: Cpu,
  'file-code': FileCode2,
  image: ImageIcon,
  message: MessageSquare,
  'shield-alert': ShieldAlert,
};

function getDefaultOrigin(): string {
  if (API_BASE_URL) {
    return API_BASE_URL;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:5173';
}

const CopyButton: React.FC<{
  value: string;
  compact?: boolean;
  dark?: boolean;
  labelCopy: string;
  labelCopied: string;
}> = ({ value, compact = false, dark = false, labelCopy, labelCopied }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored
    }
  };

  if (dark) {
    return (
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800/90 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700 hover:text-white"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            {labelCopied}
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5 text-zinc-400" />
            {labelCopy}
          </>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-200 bg-white font-medium text-zinc-700 transition hover:bg-zinc-50 hover:text-zinc-900 ${
        compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
      }`}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-600" />
          {labelCopied}
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5 text-zinc-400" />
          {labelCopy}
        </>
      )}
    </button>
  );
};

const ProviderPill: React.FC<{ tag: ProviderBadgeTag; ui: (typeof GUIDE_UI)['en'] }> = ({
  tag,
  ui,
}) => {
  if (tag === 'claude') {
    return (
      <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
        {ui.tagClaude}
      </span>
    );
  }
  if (tag === 'openai') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
        {ui.tagOpenAI}
      </span>
    );
  }
  if (tag === 'gemini') {
    return (
      <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
        {ui.tagGemini}
      </span>
    );
  }
  if (tag === 'all-providers') {
    return (
      <span className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
        {ui.tagAllProviders}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
      {ui.tagInfo}
    </span>
  );
};

const CalloutBox: React.FC<{ callout: GuideCallout }> = ({ callout }) => {
  const { lang } = useI18n();
  const styles =
    callout.tone === 'warning'
      ? {
          wrap: 'border-amber-200 bg-amber-50/80 text-amber-950',
          icon: 'text-amber-600',
          Icon: AlertTriangle,
        }
      : callout.tone === 'tip'
        ? {
            wrap: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
            icon: 'text-emerald-600',
            Icon: Lightbulb,
          }
        : {
            wrap: 'border-zinc-200 bg-zinc-50 text-zinc-900',
            icon: 'text-indigo-600',
            Icon: Info,
          };

  const IconComp = styles.Icon;

  return (
    <div className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${styles.wrap}`}>
      <IconComp className={`mt-0.5 h-4 w-4 shrink-0 ${styles.icon}`} />
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs font-semibold">{callout.title[lang]}</p>
        <p className="text-xs leading-relaxed opacity-90">{callout.body[lang]}</p>
      </div>
    </div>
  );
};

const CodeBlockView: React.FC<{
  block: GuideCodeBlock;
  labelCopy: string;
  labelCopied: string;
}> = ({ block, labelCopy, labelCopied }) => {
  const { lang } = useI18n();
  return (
    <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900/90 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide text-zinc-300">
            {block.languageLabel}
          </span>
          <span className="truncate text-xs font-medium text-zinc-300">
            {block.title[lang]}
          </span>
        </div>
        <CopyButton
          value={block.code}
          dark
          labelCopy={labelCopy}
          labelCopied={labelCopied}
        />
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-zinc-100">
        <code>{block.code}</code>
      </pre>
    </div>
  );
};

const FieldsTable: React.FC<{
  fields: GuideCopyField[];
  heading: string;
  labelCopy: string;
  labelCopied: string;
}> = ({ fields, heading, labelCopy, labelCopied }) => {
  const { lang } = useI18n();
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        {heading}
      </p>
      <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-zinc-50/70">
        {fields.map((field, idx) => (
          <div
            key={idx}
            className="flex flex-col gap-1.5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <span className="shrink-0 text-xs font-medium text-zinc-600">
              {field.label[lang]}
            </span>
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`truncate text-xs text-zinc-900 ${
                  field.mono ? 'font-mono' : 'font-medium'
                }`}
              >
                {field.value}
              </span>
              {field.copyable && (
                <CopyButton
                  value={field.value}
                  compact
                  labelCopy={labelCopy}
                  labelCopied={labelCopied}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const StepsList: React.FC<{ steps: string[]; heading: string }> = ({ steps, heading }) => (
  <div className="space-y-2">
    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
      {heading}
    </p>
    <ol className="space-y-2">
      {steps.map((step, index) => (
        <li key={index} className="flex items-start gap-2.5 text-xs leading-relaxed text-zinc-700">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 font-mono text-[10px] font-semibold text-zinc-700">
            {index + 1}
          </span>
          <span className="min-w-0 pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  </div>
);

const ScenarioAccordionItem: React.FC<{
  scenario: GuideScenario;
  isOpen: boolean;
  onToggle: () => void;
  ui: (typeof GUIDE_UI)['en'];
  labelCopy: string;
  labelCopied: string;
}> = ({ scenario, isOpen, onToggle, ui, labelCopy, labelCopied }) => {
  const { lang } = useI18n();
  const [activeVariantId, setActiveVariantId] = useState<string>(
    scenario.variants?.[0]?.id ?? ''
  );

  const IconComp = SCENARIO_ICONS[scenario.icon];
  const activeVariant =
    scenario.variants?.find((v) => v.id === activeVariantId) ?? scenario.variants?.[0];

  return (
    <div
      className={`overflow-hidden rounded-xl border bg-white transition-colors ${
        isOpen ? 'border-indigo-200 shadow-sm' : 'border-zinc-200 hover:border-zinc-300'
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-zinc-50/70"
      >
        <div className="flex min-w-0 items-start gap-3.5">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              isOpen
                ? 'border-indigo-200 bg-indigo-50 text-indigo-600'
                : 'border-zinc-200 bg-zinc-50 text-zinc-600'
            }`}
          >
            <IconComp className="h-4 w-4" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-zinc-400">
                {scenario.number}
              </span>
              <h3 className="text-sm font-semibold text-zinc-900">
                {scenario.title[lang]}
              </h3>
              <ProviderPill tag={scenario.providerTag} ui={ui} />
            </div>
            <p className="text-xs leading-relaxed text-zinc-500">
              {scenario.subtitle[lang]}
            </p>
          </div>
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-indigo-600' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="space-y-5 border-t border-zinc-100 bg-white px-5 py-5">
          <p className="text-xs leading-relaxed text-zinc-600">{scenario.intro[lang]}</p>

          {/* Direct steps if no variant switcher */}
          {scenario.steps && (
            <StepsList steps={scenario.steps[lang]} heading={ui.stepsHeading} />
          )}

          {/* Variant sub-tabs (e.g., Mode B vs Mode A, OS tabs, Python providers) */}
          {scenario.variants && scenario.variants.length > 0 && activeVariant && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 p-1">
                {scenario.variants.map((variant) => {
                  const selected = variant.id === activeVariant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setActiveVariantId(variant.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? 'bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <span>{variant.label[lang]}</span>
                      {variant.recommended && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                          {ui.recommendedBadge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-4">
                {activeVariant.summary && (
                  <p className="text-xs leading-relaxed text-zinc-600">
                    {activeVariant.summary[lang]}
                  </p>
                )}

                {activeVariant.steps && (
                  <StepsList steps={activeVariant.steps[lang]} heading={ui.stepsHeading} />
                )}

                {activeVariant.fields && activeVariant.fields.length > 0 && (
                  <FieldsTable
                    fields={activeVariant.fields}
                    heading={ui.settingsHeading}
                    labelCopy={labelCopy}
                    labelCopied={labelCopied}
                  />
                )}

                {activeVariant.codeBlocks && activeVariant.codeBlocks.length > 0 && (
                  <div className="space-y-3">
                    {activeVariant.codeBlocks.map((block, idx) => (
                      <CodeBlockView
                        key={idx}
                        block={block}
                        labelCopy={labelCopy}
                        labelCopied={labelCopied}
                      />
                    ))}
                  </div>
                )}

                {activeVariant.callout && <CalloutBox callout={activeVariant.callout} />}
              </div>
            </div>
          )}

          {/* Troubleshooting Error Table */}
          {scenario.errorTable && scenario.errorTable.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-zinc-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="px-3.5 py-2.5">{ui.errorColCode}</th>
                    <th className="px-3.5 py-2.5">{ui.errorColMeaning}</th>
                    <th className="px-3.5 py-2.5">{ui.errorColFix}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white">
                  {scenario.errorTable.map((row) => (
                    <tr key={row.code} className="align-top">
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <span className="inline-flex rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-700">
                          {row.code}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 leading-relaxed text-zinc-700">
                        {row.meaning[lang]}
                      </td>
                      <td className="px-3.5 py-2.5 leading-relaxed text-zinc-600">
                        {row.fix[lang]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Security Rules Checklist */}
          {scenario.securityRules && (
            <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                {ui.securityHeading}
              </div>
              <ul className="space-y-2 pt-1">
                {scenario.securityRules[lang].map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs leading-relaxed text-zinc-700"
                  >
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {scenario.callout && <CalloutBox callout={scenario.callout} />}
        </div>
      )}
    </div>
  );
};

export const GuidePage: React.FC = () => {
  const { lang, t } = useI18n();
  const ui = GUIDE_UI[lang];

  const defaultOrigin = useMemo(() => getDefaultOrigin(), []);
  const [serverUrl, setServerUrl] = useState<string>(defaultOrigin);
  const [previewKey, setPreviewKey] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<GuideCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  const allScenarios = useMemo(
    () => buildGuideScenarios(serverUrl, previewKey),
    [serverUrl, previewKey]
  );

  const filteredScenarios = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allScenarios.filter((s) => {
      if (selectedCategory !== 'all' && s.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        s.number,
        s.title[lang],
        s.subtitle[lang],
        s.intro[lang],
        ...(s.variants?.map((v) => v.label[lang]) ?? []),
        ...(s.errorTable?.map((e) => `${e.code} ${e.meaning[lang]}`) ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allScenarios, selectedCategory, searchQuery, lang]);

  const toggleScenario = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allFilteredOpen =
    filteredScenarios.length > 0 && filteredScenarios.every((s) => openIds.has(s.id));

  const handleToggleAll = () => {
    if (allFilteredOpen) {
      setOpenIds(new Set());
    } else {
      setOpenIds(new Set(filteredScenarios.map((s) => s.id)));
    }
  };

  return (
    <div className="space-y-6">
      {/* Self-Hosted Gateway Overview + Quick Navigation */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">{ui.overviewTitle}</h2>
            <p className="mt-0.5 text-xs text-zinc-500">{ui.clickToExpandHint}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/requests"
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800"
            >
              <Inbox className="h-3.5 w-3.5" />
              {ui.quickActionsRequest}
              <ArrowRight className="h-3 w-3" />
            </Link>
            <Link
              to="/logs"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              <FlaskConical className="h-3.5 w-3.5 text-indigo-600" />
              {ui.quickActionsTester}
            </Link>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-3.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-indigo-600" />
              <p className="text-xs font-semibold text-zinc-900">{ui.gatewayCardTitle}</p>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">{ui.gatewayCardDesc}</p>
          </div>
          <div className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              <p className="text-xs font-semibold text-zinc-900">{ui.privacyCardTitle}</p>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">{ui.privacyCardDesc}</p>
          </div>
        </div>
      </div>

      {/* Live Snippet Customizer */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="mb-3.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-700">
            {ui.configTitle}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">{ui.configSubtitle}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="guide-server-url"
                className="flex items-center gap-1.5 text-xs font-medium text-zinc-700"
              >
                <Server className="h-3.5 w-3.5 text-zinc-400" />
                {ui.serverUrlLabel}
              </label>
              {serverUrl !== defaultOrigin && (
                <button
                  type="button"
                  onClick={() => setServerUrl(defaultOrigin)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
                >
                  <RotateCcw className="h-3 w-3" />
                  {ui.resetUrl}
                </button>
              )}
            </div>
            <input
              id="guide-server-url"
              type="text"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://localhost:5173"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50/50 px-3 py-2 font-mono text-xs text-zinc-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
            />
            <p className="mt-1 text-[11px] text-zinc-400">{ui.serverUrlHint}</p>
          </div>

          <div>
            <label
              htmlFor="guide-preview-key"
              className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700"
            >
              <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
              {ui.previewKeyLabel}
            </label>
            <input
              id="guide-preview-key"
              type="text"
              value={previewKey}
              onChange={(e) => setPreviewKey(e.target.value)}
              placeholder={ui.previewKeyPlaceholder}
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50/50 px-3 py-2 font-mono text-xs text-zinc-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
            />
            <p className="mt-1 text-[11px] text-zinc-400">{ui.previewKeyHint}</p>
          </div>
        </div>
      </div>

      {/* Category Filter + Search + Expand/Collapse */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_ORDER.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-zinc-900 text-white'
                    : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                }`}
              >
                {ui.categories[cat]}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={ui.searchPlaceholder}
              className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-3 text-xs text-zinc-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>
          <button
            type="button"
            onClick={handleToggleAll}
            className="shrink-0 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
          >
            {allFilteredOpen ? ui.collapseAll : ui.expandAll}
          </button>
        </div>
      </div>

      {/* Expandable Scenario Accordions */}
      {filteredScenarios.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-12 text-center text-xs text-zinc-500">
          {ui.noResults}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredScenarios.map((scenario) => (
            <ScenarioAccordionItem
              key={scenario.id}
              scenario={scenario}
              isOpen={openIds.has(scenario.id)}
              onToggle={() => toggleScenario(scenario.id)}
              ui={ui}
              labelCopy={t('common.copy')}
              labelCopied={t('common.copied')}
            />
          ))}
        </div>
      )}
    </div>
  );
};
