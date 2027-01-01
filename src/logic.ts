import { clues, Clue } from './content';

export type ClueResult = {
    clueId: string;
    solved: boolean;
    revealed: boolean;
    seconds: number;
    letters: number;
    wrongLetters: number;
    hints: number;
    sourcesOpened: number;
};

export type LogEvent = { t: number; k: string; c?: string; cell?: string; ch?: string; ok?: boolean };

export type Session = {
    date: string;
    edition: string;
    seconds: number;
    solved: number;
    total: number;
    results: ClueResult[];
    events: LogEvent[];
    demo?: boolean;
    carry?: { clue: string; answer: string; from: string };
};

export type Settings = { gameplayId: string; share: boolean; batchCode: string; seeded: boolean; inputMode?: 'drag' | 'type' };

export type FacultyState = { edition: string; status: Record<string, 'approved' | 'rejected'>; hash: string; publishedAt: string | null };

export const clueById = (id: string): Clue => clues.filter((c) => c.id === id)[0];

export const todayISO = () => new Date().toISOString().slice(0, 10);

export function newGameplayId(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 8; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return 'DG-' + out.slice(0, 4) + '-' + out.slice(4);
}

export function defaultSettings(): Settings {
    return { gameplayId: newGameplayId(), share: false, batchCode: 'SANKALP-A', seeded: false, inputMode: 'drag' };
}

export function defaultFaculty(): FacultyState {
    return { edition: 'e-2027-01-01', status: {}, hash: '', publishedAt: null };
}

// FNV-1a over the edition's own text. The faculty approval is bound to this
// string, so publishing an edited puzzle is refused rather than approved by
// accident.
export function contentHash(clues: Clue[], editionId: string): string {
    const body = editionId + '|' + clues.map((c) => [c.id, c.answer, c.clue, c.source.headline].join('~')).join('|');
    let h = 0x811c9dc5;
    for (let i = 0; i < body.length; i += 1) {
        h ^= body.charCodeAt(i);
        h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
}

export function mmss(total: number): string {
    const s = Math.max(0, Math.round(total));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
}

export function pct(value: number): string {
    return Math.round(value * 100) + '%';
}

export function dayLabel(iso: string): string {
    const d = new Date(iso + 'T12:00:00');
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function daysBetween(a: string, b: string): number {
    const t1 = new Date(a + 'T12:00:00').getTime();
    const t2 = new Date(b + 'T12:00:00').getTime();
    return Math.round((t2 - t1) / 86400000);
}

export function addDays(iso: string, n: number): string {
    const d = new Date(iso + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
}

export function streak(history: Session[]): number {
    // A forgiving streak: two rest days a month are free and automatic, so one
    // missed evening never wipes out three weeks of playing.
    const days = new Set(history.map((s) => s.date));
    if (!days.size) return 0;
    const today = todayISO();
    let cursor = days.has(today) ? today : addDays(today, -1);
    let count = 0;
    let rests = 0;
    for (let step = 0; step < 120; step += 1) {
        if (days.has(cursor)) {
            count += 1;
        } else {
            rests += 1;
            if (rests > 2) break;
        }
        cursor = addDays(cursor, -1);
    }
    return count;
}

export type TopicStat = { topic: string; attempted: number; solved: number; rate: number };

export function topicStats(sessions: Session[]): TopicStat[] {
    const map: Record<string, { attempted: number; solved: number }> = {};
    sessions.forEach((s) => {
        s.results.forEach((r) => {
            const clue = clueById(r.clueId);
            if (!clue) return;
            map[clue.topic] = map[clue.topic] || { attempted: 0, solved: 0 };
            map[clue.topic].attempted += 1;
            if (r.solved) map[clue.topic].solved += 1;
        });
    });
    return Object.keys(map)
        .map((topic) => ({ topic, attempted: map[topic].attempted, solved: map[topic].solved, rate: map[topic].solved / map[topic].attempted }))
        .sort((a, b) => a.rate - b.rate);
}

// Plain-language advice built from this device's own numbers. No model, no
// server: two rules over the same table the student can see.
export function adviceLines(history: Session[]): string[] {
    if (!history.length) return ['Nothing recorded yet. Play today\u2019s edition and this line writes itself from your own numbers.'];
    const topics = topicStats(history);
    const lines: string[] = [];
    const weakest = topics.filter((t) => t.attempted >= 2)[0];
    if (weakest) {
        lines.push(
            weakest.topic + ' is the topic you remember least: ' + weakest.solved + ' of ' + weakest.attempted + ' clues solved in the last ' + history.length + ' sessions.'
        );
    }
    const hints = history.reduce((n, s) => n + s.results.reduce((m, r) => m + r.hints, 0), 0);
    const avg = Math.round(history.reduce((n, s) => n + s.seconds, 0) / history.length);
    if (hints > 0) lines.push('You used ' + hints + ' hints in those sessions. Try one clue without a hint before you take one.');
    lines.push('Your average finish is ' + mmss(avg) + ', against a four-minute limit.');
    const missed = history[0].results.filter((r) => !r.solved);
    if (missed.length) {
        lines.push('Yesterday you left ' + missed.length + ' clue' + (missed.length === 1 ? '' : 's') + ' unsolved; ' + missed.length + ' question' + (missed.length === 1 ? '' : 's') + ' come back on ' + dayLabel(addDays(history[0].date, 7)) + '.');
    }
    return lines;
}

export type DueItem = { clue: Clue; dueOn: string; sourceDate: string };

// A fact missed on a day comes back seven days later as a plain question.
export function revisionQueue(history: Session[]): { due: DueItem[]; upcoming: DueItem[] } {
    const today = todayISO();
    const byClue: Record<string, DueItem> = {};
    history.forEach((s) => {
        s.results.forEach((r) => {
            if (r.solved) return;
            const clue = clueById(r.clueId);
            if (!clue) return;
            const dueOn = addDays(s.date, 7);
            const previous = byClue[clue.id];
            if (!previous || dueOn < previous.dueOn) byClue[clue.id] = { clue, dueOn, sourceDate: s.date };
        });
    });
    const all = Object.keys(byClue).map((k) => byClue[k]);
    const byDate = (a: DueItem, b: DueItem) => a.dueOn.localeCompare(b.dueOn);
    return {
        due: all.filter((i) => daysBetween(today, i.dueOn) <= 0).sort(byDate),
        upcoming: all.filter((i) => daysBetween(today, i.dueOn) > 0).sort(byDate),
    };
}

export function normalise(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function checkAnswer(clue: Clue, given: string): boolean {
    const value = normalise(given);
    if (!value) return false;
    return clue.accept.some((a) => normalise(a) === value);
}

// The exact payload that would leave this device: per-clue counts, no student
// row and no gameplay ID.
export function aggregatePayload(session: Session | null, batchCode: string) {
    if (!session) return null;
    return {
        batch: batchCode,
        date: session.date,
        completion: session.solved + '/' + session.total,
        seconds: session.seconds,
        clues: session.results.map((r) => ({
            clue: r.clueId,
            solved: r.solved ? 1 : 0,
            hints: r.hints,
        })),
    };
}

// Day-7 check: all eight facts, unaided, shuffled. Retention is reported with
// the split by what the student did on the day, because a rate over only the
// facts they missed would flatter the product.
export type CheckResult = { editionDate: string; checkedOn: string; answers: Record<string, boolean> };

export function retention(session: Session, check: CheckResult) {
    const rows = clues.map((clue) => {
        const dayZero = session.results.filter((r) => r.clueId === clue.id)[0];
        return { clue, solvedOnDay: Boolean(dayZero && dayZero.solved), recalled: Boolean(check.answers[clue.id]) };
    });
    const recalled = rows.filter((r) => r.recalled).length;
    const solvedRows = rows.filter((r) => r.solvedOnDay);
    const missedRows = rows.filter((r) => !r.solvedOnDay);
    return {
        rows,
        recalled,
        total: rows.length,
        rate: recalled / rows.length,
        solvedSplit: { recalled: solvedRows.filter((r) => r.recalled).length, total: solvedRows.length },
        missedSplit: { recalled: missedRows.filter((r) => r.recalled).length, total: missedRows.length },
    };
}

// Deterministic shuffle so the order is fixed for the day but not the grid order.
export function shuffleFor(seed: string, list: Clue[]): Clue[] {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
        h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
        const j = h % (i + 1);
        const tmp = out[i];
        out[i] = out[j];
        out[j] = tmp;
    }
    return out;
}

export function sessionCsv(): string {
    const header = ['clue_number', 'direction', 'topic', 'answer', 'participants', 'solved', 'solve_rate', 'avg_seconds', 'hints', 'top_wrong_letter'];
    return header.join(',');
}

const TOPIC_LABEL = /^\s*(sport|sports|entertainment|current[ _]affairs|economy|business|science|technology|health|education|politics|world|national|international)\s*:\s*/i;

/** A clue as it should read on screen: one sentence, no doubled label, no stray quotes. */
export function cleanClueText(raw: string): string {
    let text = String(raw || '');
    text = text.replace(TOPIC_LABEL, '');
    text = text.replace(/\s+/g, ' ').trim();
    text = text.replace(/^[\s'\"\u2018\u201c]+/, '').replace(/[\s'\"\u2019\u201d]+$/, '');
    text = text.replace(/\s+([,.!?;:])/g, '$1');
    return text.trim();
}
