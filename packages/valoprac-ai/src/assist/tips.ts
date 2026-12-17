import type { UiAction } from './catalog.ts';

/** Signals the host page reports. Times are epoch ms. */
export type UiEvent =
  | { type: 'pointerLockError'; at: number }
  /** One frame-rate sample, e.g. once per second while playing. */
  | { type: 'fps'; at: number; fps: number }
  | { type: 'sessionEnded'; at: number; elapsedSec: number; plannedSec?: number }
  | { type: 'settingChanged'; at: number; key: string }
  | { type: 'searchFailed'; at: number; query: string };

export type TipId = 'pointerLock' | 'lowFps' | 'quitEarly' | 'settingChurn' | 'sensitivityChurn' | 'searchFailed' | 'takeBreak';

export interface Tip {
  id: TipId;
  /** Korean, one or two sentences. */
  text: string;
  action?: UiAction;
}

export interface TipState {
  lastShownAt: number | null;
  tips: Partial<Record<TipId, { shownAt: number; dismissals: number; muted: boolean }>>;
}

export interface TipOptions {
  /** Minimum gap between any two tips. */
  globalCooldownMs?: number;
  /** How long a tip stays quiet after being shown; doubles with each dismissal. */
  tipCooldownMs?: number;
  /** Keys whose churn means "still looking for a sensitivity" (host naming). */
  sensitivityKeys?: readonly string[];
}

const MIN = 60_000, DAY = 86_400_000;

const TIPS: Record<TipId, Tip> = {
  pointerLock: { id: 'pointerLock', text: '마우스가 잘 잠기지 않나요? 게임 화면을 한 번 직접 클릭해야 브라우저가 마우스를 잠글 수 있어요.', action: { type: 'openHelp', articleId: 'pointer-lock' } },
  lowFps: { id: 'lowFps', text: '프레임이 계속 낮아요. 설정에서 렌더 배율과 그림자 품질부터 낮춰 보세요.', action: { type: 'openHelp', articleId: 'graphics' } },
  quitEarly: { id: 'quitEarly', text: '세션이 짧게 끝나는 일이 이어지네요. 2분짜리 측정 드릴로 짧게 기록해도 진단에는 충분해요.', action: { type: 'askAI', intent: 'plan' } },
  sensitivityChurn: { id: 'sensitivityChurn', text: '감도를 여러 번 바꾸고 있어요. 감도 비교 방법론을 참고해 후보를 번갈아 시험하면 차이가 더 분명히 보여요.', action: { type: 'openPage', page: 'guide', url: 'https://valoprac.trade/aim-methodology.html' } },
  settingChurn: { id: 'settingChurn', text: '같은 설정을 여러 번 바꾸고 있어요. 한 값으로 몇 세션 기록한 뒤 기록 화면에서 비교하면 판단이 쉬워요.', action: { type: 'openPage', page: 'history' } },
  takeBreak: { id: 'takeBreak', text: '기록이 평소보다 내려가고 있어요. 5–10분 쉬었다가 하면 보통 다시 올라와요.' },
  searchFailed: { id: 'searchFailed', text: '찾는 게 안 나오면 AI 코치에게 문장으로 물어보세요. 예: “마우스가 안 잠겨요”, “스프레이 연습 시작”.' },
};

/**
 * Notices friction from UI events and offers at most one short tip at a time.
 * Never nags: a global cooldown between tips, a per-tip cooldown that doubles
 * each time the player dismisses it, and "don't show again" for good.
 */
export class TipMonitor {
  private state: TipState;
  private readonly globalCooldown: number;
  private readonly tipCooldown: number;
  private readonly sensitivityKeys: readonly string[];
  // Short-lived signal buffers (not persisted).
  private lockErrors: number[] = [];
  private fpsEwma: number | null = null;
  private lowSince: number | null = null;
  private early: number[] = [];
  private changes: { at: number; key: string }[] = [];
  private failedSearches: number[] = [];

  constructor(state?: TipState, options: TipOptions = {}) {
    this.state = state ? structuredClone(state) : { lastShownAt: null, tips: {} };
    this.globalCooldown = options.globalCooldownMs ?? 3 * MIN;
    this.tipCooldown = options.tipCooldownMs ?? DAY;
    this.sensitivityKeys = options.sensitivityKeys ?? ['sensitivity', 'sens', 'dpi', 'adsSensitivity'];
  }

  /** Feed one event; returns a tip to show now, or null. */
  observe(event: UiEvent): Tip | null {
    const at = event.at;
    const within = (list: number[], ms: number) => list.filter((t) => at - t <= ms);
    let candidate: TipId | null = null;
    switch (event.type) {
      case 'pointerLockError':
        this.lockErrors = [...within(this.lockErrors, MIN), at];
        if (this.lockErrors.length >= 2) candidate = 'pointerLock';
        break;
      case 'fps': {
        if (!Number.isFinite(event.fps) || event.fps <= 0) break;
        this.fpsEwma = this.fpsEwma === null ? event.fps : 0.8 * this.fpsEwma + 0.2 * event.fps;
        if (this.fpsEwma < 45) {
          this.lowSince ??= at;
          if (at - this.lowSince >= 10_000) candidate = 'lowFps';
        } else this.lowSince = null;
        break;
      }
      case 'sessionEnded': {
        const quit = event.elapsedSec < 20 || (event.plannedSec !== undefined && event.elapsedSec < 0.3 * event.plannedSec);
        this.early = quit ? [...within(this.early, 30 * MIN), at] : [];
        if (this.early.length >= 3) candidate = 'quitEarly';
        break;
      }
      case 'settingChanged': {
        this.changes = [...this.changes.filter((c) => at - c.at <= 5 * MIN), { at, key: event.key }];
        if (this.changes.filter((c) => c.key === event.key).length >= 4)
          candidate = this.sensitivityKeys.includes(event.key) ? 'sensitivityChurn' : 'settingChurn';
        break;
      }
      case 'searchFailed':
        this.failedSearches = [...within(this.failedSearches, 2 * MIN), at];
        if (this.failedSearches.length >= 2) candidate = 'searchFailed';
        break;
    }
    return candidate && this.allowed(candidate, at) ? this.show(candidate, at) : null;
  }

  /**
   * A signal detected outside the UI event stream (e.g. results going downhill).
   * Same cooldowns and mute as every other tip; `text` replaces the default wording.
   */
  offer(id: TipId, at: number, text?: string): Tip | null {
    if (!this.allowed(id, at)) return null;
    const tip = this.show(id, at);
    return text ? { ...tip, text } : tip;
  }

  /** The player closed the tip: wait twice as long before showing it again. */
  dismiss(id: TipId): void {
    const t = this.state.tips[id];
    if (t) t.dismissals++;
  }

  /** "다시 보지 않기". */
  mute(id: TipId): void {
    const t = (this.state.tips[id] ??= { shownAt: 0, dismissals: 0, muted: false });
    t.muted = true;
  }

  snapshot(): TipState {
    return structuredClone(this.state);
  }

  private allowed(id: TipId, at: number): boolean {
    if (this.state.lastShownAt !== null && at - this.state.lastShownAt < this.globalCooldown) return false;
    const t = this.state.tips[id];
    if (!t) return true;
    return !t.muted && at - t.shownAt >= this.tipCooldown * 2 ** t.dismissals;
  }

  private show(id: TipId, at: number): Tip {
    const prev = this.state.tips[id];
    this.state.tips[id] = { shownAt: at, dismissals: prev?.dismissals ?? 0, muted: false };
    this.state.lastShownAt = at;
    // The signal has been answered; start counting afresh.
    if (id === 'pointerLock') this.lockErrors = [];
    if (id === 'lowFps') this.lowSince = null;
    if (id === 'quitEarly') this.early = [];
    if (id === 'searchFailed') this.failedSearches = [];
    if (id === 'settingChurn' || id === 'sensitivityChurn') this.changes = [];
    return structuredClone(TIPS[id]);
  }
}
