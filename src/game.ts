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
    const day = Math.floor(new Date((dateISO || '2027-01-01') + 'T12:00:00').getTime() / 86400000);
    const order: Mode[] = ['classic', 'fast', 'classic', 'showdown', 'fast', 'classic', 'fast'];
    return MODES[order[Math.abs(day) % order.length]];
}

export type Progress = { xp: number; muted: boolean };

export function defaultProgress(): Progress {
    return { xp: 0, muted: false };
}

export const LEVEL_STEP = 120;

export function levelOf(xp: number): number {
    return Math.floor(xp / LEVEL_STEP) + 1;
}

export const UNLOCKS = [
    'Warm grid theme',
    'Fast five mode',
    'One-clue showdown',
    'Plum grid theme',
    'Streak flame',
    'Midnight grid theme',
];

export function unlockFor(level: number): string {
    return UNLOCKS[Math.min(UNLOCKS.length - 1, Math.max(0, level - 1))];
}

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
