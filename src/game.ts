// The game layer: modes, XP, combo, sound and the shareable card.
// Nothing here decides what a clue says; it only decides how a round feels.

export type Mode = 'classic' | 'fast' | 'showdown';

export type ModeConfig = { mode: Mode; label: string; clues: number; seconds: number; line: string };

const MODES: Record<Mode, ModeConfig> = {
    classic: { mode: 'classic', label: 'Classic grid', clues: 8, seconds: 240, line: 'All eight clues, four minutes.' },
    fast: { mode: 'fast', label: 'Fast five', clues: 5, seconds: 150, line: 'Five clues, two and a half minutes.' },
    showdown: { mode: 'showdown', label: 'One-clue showdown', clues: 1, seconds: 75, line: 'One clue. Seventy-five seconds.' },
};

// The day's mode rotates on a fixed cycle so the app is a different shape each
// day. Every mode is built from the same live edition, never scripted content.
export function modeFor(dateISO: string): ModeConfig {
    // One scored format for the pilot: eight clues, four minutes, every day, so
    // day-to-day numbers compare and the ritual holds. Fast five and showdown
    // stay in the code as practice rounds, outside the scored edition.
    return MODES.classic;
}

export function practiceMode(name: 'fast' | 'showdown'): ModeConfig {
    return MODES[name];
}

export type Progress = { xp: number; muted: boolean; bestCombo?: number };

export function defaultProgress(): Progress {
    return { xp: 0, muted: false, bestCombo: 0 };
}

export const LEVEL_STEP = 120;

export function levelOf(xp: number): number {
    return Math.floor(xp / LEVEL_STEP) + 1;
}

// Levels are levels. There is no unlock list until the themes behind it are
// real, because a named unlock that unlocks nothing is a promise the app breaks.

export function xpToNext(xp: number): { into: number; need: number; pct: number } {
    const into = xp % LEVEL_STEP;
    return { into, need: LEVEL_STEP, pct: Math.round((into / LEVEL_STEP) * 100) };
}

// One tap copies a card made of the grid: green for a word landed, pale for a
// word left. No score, no grade, just the shape of the round.
export function shareCard(opts: {
    date: string;
    mode: string;
    landed: boolean[];
    seconds: number;
    streak: number;
}): string {
    const filled = opts.landed.filter(Boolean).length;
    const squares = opts.landed.map((ok) => (ok ? '\u{1F7E9}' : '\u{2B1C}')).join('');
    const mm = Math.floor(opts.seconds / 60);
    const ss = String(opts.seconds % 60).padStart(2, '0');
    return [
        'News Recall \u00b7 ' + opts.date + ' \u00b7 ' + opts.mode,
        squares,
        filled + '/' + opts.landed.length + ' words \u00b7 ' + mm + ':' + ss + ' \u00b7 ' + opts.streak + '-day streak',
    ].join('\n');
}

// Sound, made in the browser: no files, no assets, muted until switched on.
let ctx: AudioContext | null = null;

export function playSound(kind: 'snap' | 'word' | 'win', muted: boolean) {
    if (muted) return;
    try {
        const AudioCtor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext });
        const Ctor = AudioCtor.AudioContext || AudioCtor.webkitAudioContext;
        if (!Ctor) return;
        ctx = ctx || new Ctor();
        const now = ctx.currentTime;
        const notes = kind === 'snap' ? [520] : kind === 'word' ? [523, 659] : [523, 659, 784];
        notes.forEach((freq, i) => {
            const osc = ctx!.createOscillator();
            const gain = ctx!.createGain();
            osc.type = 'triangle';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, now + i * 0.07);
            gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.07 + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.07 + 0.18);
            osc.connect(gain).connect(ctx!.destination);
            osc.start(now + i * 0.07);
            osc.stop(now + i * 0.07 + 0.2);
        });
    } catch (e) {
        /* a browser without audio is still a playable game */
    }
}

// A challenge link carries the sender's time in the URL, so the friend opens the
// same puzzle and is told what to beat. No server, no account, no tracking.
export function challengeFromUrl(): number | null {
    try {
        const raw = new URLSearchParams(window.location.search).get('beat');
        if (!raw) return null;
        const seconds = parseInt(raw, 10);
        return Number.isFinite(seconds) && seconds > 0 && seconds < 3600 ? seconds : null;
    } catch (e) {
        return null;
    }
}

export function challengeUrl(seconds: number): string {
    // retired: a link that carries one student's time tells another student how
    // fast someone else was, which the privacy line does not allow
    try {
        const url = new URL(window.location.href.split('?')[0]);
        url.searchParams.set('beat', String(seconds));
        return url.toString();
    } catch (e) {
        return '';
    }
}
