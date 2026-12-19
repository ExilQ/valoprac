import { defaultCommands, type UiAction } from '../assist/catalog.ts';
import { DRILLS } from '../coach/drills.ts';
import { HELP_ARTICLES } from '../coach/knowledge.ts';
import { SKILLS } from '../coach/skills.ts';
import type { SkillId } from '../coach/types.ts';
import { isElement, type ElementNode } from './lang.ts';

/** What a pressed button asks the host to do. The host still validates and confirms as it does for typed commands. */
export type GenUIAction = { kind: 'ui'; action: UiAction } | { kind: 'ask'; question: string };

let commands: Map<string, UiAction> | null = null;

/** The action behind a Drill, CommandButton or AskButton node; null for anything else. */
export function actionFor(node: ElementNode): GenUIAction | null {
  if (node.typeName === 'AskButton' && typeof node.props.question === 'string') return { kind: 'ask', question: node.props.question };
  if (node.typeName === 'CommandButton') {
    commands ??= new Map(defaultCommands().map((c) => [c.id, c.action]));
    const a = commands.get(String(node.props.commandId));
    return a ? { kind: 'ui', action: a } : null;
  }
  if (node.typeName === 'Drill') {
    const d = DRILLS.find((x) => x.id === node.props.drillId);
    return d ? { kind: 'ui', action: { type: 'startDrill', drillId: d.id, mode: d.mode, settings: { ...d.settings } } } : null;
  }
  return null;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]!);
const nl = (s: unknown) => escapeHtml(s).replace(/\n/g, '<br>');

const CONFIDENCE_KO = { high: '신뢰도 높음', medium: '신뢰도 보통', low: '신뢰도 낮음', insufficient: '판단 보류' } as Record<string, string>;
const TREND_KO = { improving: '↗ 개선 중', flat: '→ 정체', declining: '↘ 하락 중', unknown: '' } as Record<string, string>;
const STATUS_KO = { met: '달성', missed: '미달', in_progress: '진행 중', not_started: '시작 전' } as Record<string, string>;
const DIR_KO = { better: '좋아짐', worse: '주춤', same: '비슷' } as Record<string, string>;

const tone = (n: ElementNode) => (typeof n.props.tone === 'string' ? ` vp-${escapeHtml(n.props.tone)}` : '');
const kids = (v: unknown) => (Array.isArray(v) ? v.filter(isElement) : []);
const button = (label: unknown, a: GenUIAction | null, primary = false) =>
  a ? `<button type="button" class="vp-btn${primary ? ' vp-primary' : ''}" data-vp-action="${escapeHtml(JSON.stringify(a))}">${escapeHtml(label)}</button>` : '';

/**
 * Renders a validated tree as an HTML string: every value escaped, no inline
 * script or style, actions as `data-vp-action` JSON for one delegated click
 * handler (`JSON.parse(el.dataset.vpAction)` → GenUIAction). For React hosts,
 * map `typeName` to components instead; this is for previews and plain pages.
 */
export function renderHtml(node: ElementNode): string {
  const p = node.props;
  switch (node.typeName) {
    case 'Report':
      return `<article class="vp-report${tone(node)}"><h3>${escapeHtml(p.title)}</h3>${kids(p.children).map(renderHtml).join('')}</article>`;
    case 'Section':
      return `<section class="vp-section"><h4>${escapeHtml(p.title)}</h4>${kids(p.children).map(renderHtml).join('')}</section>`;
    case 'Text':
      return `<p class="vp-text${tone(node)}">${nl(p.body)}</p>`;
    case 'Stats':
      return `<div class="vp-stats">${kids(p.items).map(renderHtml).join('')}</div>`;
    case 'Stat':
      return `<div class="vp-stat${tone(node)}"><span class="vp-label">${escapeHtml(p.label)}</span><strong>${escapeHtml(p.value)}</strong>${p.note ? `<small>${escapeHtml(p.note)}</small>` : ''}</div>`;
    case 'SkillBar': {
      const score = Math.max(0, Math.min(100, Number(p.score)));
      const label = SKILLS[p.skill as SkillId]?.label ?? '';
      return `<div class="vp-skill" data-confidence="${escapeHtml(p.confidence)}"><span class="vp-label">${escapeHtml(label)}</span><span class="vp-track"><span class="vp-fill" style="width:${score}%"></span></span><span class="vp-value">${escapeHtml(p.value)}</span><small>${escapeHtml(CONFIDENCE_KO[String(p.confidence)] ?? '')} ${escapeHtml(TREND_KO[String(p.trend)] ?? '')}</small></div>`;
    }
    case 'Finding':
      return `<div class="vp-finding"><h5>${escapeHtml(p.title)}</h5><p>${nl(p.headline)}</p>${kids(p.evidence).length ? `<ul>${kids(p.evidence).map(renderHtml).join('')}</ul>` : ''}</div>`;
    case 'Evidence':
      return `<li><b>${escapeHtml(p.metric)}</b> ${escapeHtml(p.value)}${p.detail ? ` — ${escapeHtml(p.detail)}` : ''}</li>`;
    case 'Compare':
      return `<div class="vp-compare vp-${escapeHtml(p.direction)}"><span class="vp-label">${escapeHtml(p.label)}</span><span>${escapeHtml(p.before)} → <strong>${escapeHtml(p.now)}</strong></span><small>${escapeHtml(DIR_KO[String(p.direction)] ?? '')}</small></div>`;
    case 'Bars':
      return `<figure class="vp-bars"><figcaption>${escapeHtml(p.title)}</figcaption>${kids(p.items).map(renderHtml).join('')}</figure>`;
    case 'Bar': {
      const max = Number(p.max) > 0 ? Number(p.max) : 1;
      const w = Math.round(Math.max(0, Math.min(1, Number(p.value) / max)) * 100);
      return `<div class="vp-bar${tone(node)}"><span class="vp-label">${escapeHtml(p.label)}</span><span class="vp-track"><span class="vp-fill" style="width:${w}%"></span></span><span class="vp-value">${escapeHtml(p.display)}</span></div>`;
    }
    case 'Drill': {
      const d = DRILLS.find((x) => x.id === p.drillId);
      if (!d) return '';
      return `<div class="vp-drill"><h5>${escapeHtml(d.title)} <small>${escapeHtml(p.minutes)}분</small></h5><p>${nl(p.reason)}</p><p class="vp-how">${escapeHtml(d.instructions)}</p>${p.success ? `<p class="vp-goal">성공 기준: ${escapeHtml(p.success)}</p>` : ''}${button('시작', actionFor(node), true)}</div>`;
    }
    case 'Step':
      return `<div class="vp-step vp-${escapeHtml(p.status)}"><span class="vp-badge">${escapeHtml(STATUS_KO[String(p.status)] ?? '')}</span><span>${escapeHtml(p.title)}</span>${Array.isArray(p.goals) && p.goals.length ? `<ul>${p.goals.map((g) => `<li>${escapeHtml(g)}</li>`).join('')}</ul>` : ''}</div>`;
    case 'HelpLink': {
      const a = HELP_ARTICLES.find((x) => x.id === p.articleId);
      if (!a) return '';
      const more = a.link?.startsWith('https://valoprac.trade/') ? ` <a href="${escapeHtml(a.link)}" rel="noopener">자세히</a>` : '';
      return `<div class="vp-help"><h5>${escapeHtml(a.title)}</h5><p>${nl(a.body)}${more}</p></div>`;
    }
    case 'Buttons':
      return `<div class="vp-buttons">${kids(p.items).map(renderHtml).join('')}</div>`;
    case 'CommandButton':
    case 'AskButton':
      return button(p.label, actionFor(node));
    case 'Note':
      return `<p class="vp-note">※ ${escapeHtml(p.text)}</p>`;
    default:
      return '';
  }
}

/** Minimal styles for renderHtml, scoped to .vp-report; dark by default like VALOPRAC. */
export const GENUI_CSS = `.vp-report{font:14px/1.5 system-ui,sans-serif;color:#e8ecf1;background:#121821;border:1px solid #263243;border-radius:12px;padding:14px;max-width:560px}
.vp-report h3{margin:0 0 10px;font-size:16px}.vp-report h4,.vp-report h5{margin:10px 0 6px;font-size:14px}
.vp-stats{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.vp-stat{flex:1 1 90px;background:#1a2230;border-radius:8px;padding:8px;display:flex;flex-direction:column}
.vp-stat strong{font-size:18px}.vp-label{color:#9fb0c3;font-size:12px}.vp-report small{color:#8394a8}
.vp-skill,.vp-bar{display:grid;grid-template-columns:110px 1fr auto;gap:8px;align-items:center;margin:4px 0}.vp-skill small{grid-column:2/4}
.vp-track{height:8px;background:#243041;border-radius:4px;overflow:hidden}.vp-fill{display:block;height:100%;background:#4aa3ff}
.vp-good .vp-fill,.vp-good strong{color:#5fd38d;background-color:transparent}.vp-good .vp-fill{background:#5fd38d}.vp-warn .vp-fill{background:#ff9b52}.vp-warn strong{color:#ff9b52}
.vp-finding,.vp-drill,.vp-help,.vp-step{background:#1a2230;border-radius:8px;padding:8px 10px;margin:8px 0}.vp-finding ul,.vp-step ul{margin:4px 0;padding-left:18px;color:#b8c4d2}
.vp-compare{display:flex;gap:8px;align-items:baseline;margin:4px 0}.vp-compare.vp-better strong{color:#5fd38d}.vp-compare.vp-worse strong{color:#ff9b52}
.vp-badge{font-size:12px;border-radius:999px;padding:1px 8px;margin-right:6px;background:#2a3648}.vp-met .vp-badge{background:#1f4d33}.vp-missed .vp-badge{background:#5a3420}
.vp-buttons{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.vp-btn{font:inherit;color:#e8ecf1;background:#243041;border:1px solid #33435a;border-radius:8px;padding:6px 10px;cursor:pointer}.vp-primary{background:#ff4655;border-color:#ff4655}
.vp-note{color:#8394a8;font-size:12px;margin-top:10px}.vp-bars{margin:8px 0}.vp-bars figcaption{color:#9fb0c3;font-size:12px;margin-bottom:4px}.vp-how{color:#b8c4d2}.vp-goal{color:#9fb0c3;font-size:12px}`;
