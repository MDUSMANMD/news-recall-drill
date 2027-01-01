import React from 'react';
import { clues as allClues, Clue, edition, gridRows, gridCols } from './content';
import { playSound, xpToNext } from './game';
import { cleanClueText, ClueResult, LogEvent, Session, mmss, todayISO } from './logic';

type Acc = { seconds: number; letters: number; wrong: number; hints: number; sources: number };
type Tile = { id: string; ch: string };

function cellKey(r: number, c: number) {
    return r + ',' + c;
}

function cellsOf(clue: Clue): string[] {
    const out: string[] = [];
    for (let i = 0; i < clue.answer.length; i += 1) {
        out.push(cellKey(clue.row + (clue.dir === 'down' ? i : 0), clue.col + (clue.dir === 'across' ? i : 0)));
    }
    return out;
}

function buildClueCells(list: Clue[]) {
    const map: Record<string, string[]> = {};
    list.forEach((c) => {
        map[c.id] = cellsOf(c);
    });
    return map;
}

function buildCellClues(list: Clue[], cells: Record<string, string[]>) {
    const map: Record<string, string[]> = {};
    list.forEach((c) => {
        cells[c.id].forEach((k) => {
            map[k] = map[k] || [];
            if (map[k].indexOf(c.id) === -1) map[k].push(c.id);
        });
    });
    return map;
}

function buildCellNumbers(list: Clue[]) {
    const map: Record<string, number> = {};
    const seen: Record<string, boolean> = {};
    list
        .slice()
        .sort((a, b) => (a.row - b.row) || (a.col - b.col))
        .forEach((c) => {
            const k = cellKey(c.row, c.col);
            if (!seen[k]) {
                seen[k] = true;
                map[k] = c.number;
            }
        });
    return map;
}

function emptyAcc(): Acc {
    return { seconds: 0, letters: 0, wrong: 0, hints: 0, sources: 0 };
}

// Letters that plausibly belong to each topic, used as decoys when the edition
// has no other clue on that topic to draw from.
const TOPIC_LETTERS: Record<string, string> = {
    sports: 'RSTLNVK',
    entertainment: 'AEIOURLM',
    current_affairs: 'AEINRSTP',
    economy: 'EINRSAT',
    science: 'AEILTNOR',
    politics: 'AEINROSL',
    world: 'AEIORUNL',
};

// The bank: one tile per letter of the answer, plus two or three decoys drawn
// from the same topic, so the bank is a choice and not an anagram. Shuffled the
// same way every time that clue is opened.
function tilesFor(clue: Clue, topicLetters: string): Tile[] {
    const tiles = clue.answer.split('').map((ch, i) => ({ id: clue.id + ':' + i, ch }));
    const decoyCount = clue.answer.length >= 6 ? 3 : 2;
    const pool = (topicLetters || TOPIC_LETTERS[clue.topic] || 'EARNST').split('');
    const start = clue.answer.length % Math.max(1, pool.length);
    const decoys: string[] = [];
    for (let step = 0; step < pool.length && decoys.length < decoyCount; step += 1) {
        const ch = pool[(start + step) % pool.length];
        if (decoys.indexOf(ch) === -1) decoys.push(ch);
    }
    decoys.forEach((ch, i) => tiles.push({ id: clue.id + ':x' + i, ch }));
    let seed = 0;
    for (let i = 0; i < clue.id.length; i += 1) seed = (seed * 31 + clue.id.charCodeAt(i)) % 100000;
    for (let i = tiles.length - 1; i > 0; i -= 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        const j = seed % (i + 1);
        const swap = tiles[i];
        tiles[i] = tiles[j];
        tiles[j] = swap;
    }
    return tiles;
}

export function Puzzle(props: {
    seconds: number;
    inputMode?: 'drag' | 'type';
    level?: number;
    streakDays?: number;
    count?: number;
    modeLabel?: string;
    xp?: number;
    muted?: boolean;
    bestCombo?: number;
    revision?: { clue: string; answer: string; from: string } | null;
    onFinish: (session: Session) => void;
}) {
    const clues = React.useMemo(() => allClues.slice(0, props.count || allClues.length), [props.count]);
    const typing = props.inputMode === 'type';
    const [remaining, setRemaining] = React.useState(props.seconds);
    const [placed, setPlaced] = React.useState<Record<string, string>>({});
    const opener = React.useMemo(() => {
        const flagged = clues.filter((c) => (c as Clue & { easy?: boolean }).easy)[0];
        if (flagged) return flagged;
        // no flag from the editor: the shortest answer is the gentlest start
        return clues.slice().sort((a, b) => a.answer.length - b.answer.length)[0] || clues[0];
    }, [clues.length]);
    const [activeId, setActiveId] = React.useState<string>(opener.id);
    const [solved, setSolved] = React.useState<Record<string, boolean>>({});
    const [revealed, setRevealed] = React.useState<Record<string, boolean>>({});
    const [sourceFor, setSourceFor] = React.useState<string | null>(null);
    const [note, setNote] = React.useState<string>('');
    const [picked, setPicked] = React.useState<string | null>(null);
    const [drag, setDrag] = React.useState<{ tileId: string; x: number; y: number; over: string | null } | null>(null);
    const [typed, setTyped] = React.useState<Record<string, string>>({});
    const [popped, setPopped] = React.useState<string>('');
    const [combo, setCombo] = React.useState(0);
    const [bestCombo, setBestCombo] = React.useState(props.bestCombo || 0);
    const [freezeUsed, setFreezeUsed] = React.useState(false);
    const [revisionAnswer, setRevisionAnswer] = React.useState('');
    const [revisionResult, setRevisionResult] = React.useState<'' | 'right' | 'shown'>('');
    const [gain, setGain] = React.useState<string>('');
    const [xp, setXp] = React.useState<number>(props.xp || 0);
    const [cursor, setCursor] = React.useState(0);
    const inputRef = React.useRef<HTMLInputElement | null>(null);

    const acc = React.useRef<Record<string, Acc>>({});
    const events = React.useRef<LogEvent[]>([]);
    const clueStart = React.useRef<number>(Date.now());
    const startedAt = React.useRef<number>(Date.now());
    const finished = React.useRef(false);
    const activeRef = React.useRef<string>(activeId);
    const placedRef = React.useRef<Record<string, string>>({});
    const dragRef = React.useRef<{ tileId: string; moved: boolean } | null>(null);

    clues.forEach((c) => {
        if (!acc.current[c.id]) acc.current[c.id] = emptyAcc();
    });

    activeRef.current = activeId;
    placedRef.current = placed;

    const clueCells = React.useMemo(() => buildClueCells(clues), [clues.length, clues[0] ? clues[0].id : '']);
    const cellClues = React.useMemo(() => buildCellClues(clues, clueCells), [clues.length, clueCells]);
    const cellNumbers = React.useMemo(() => buildCellNumbers(clues), [clues.length, clues[0] ? clues[0].id : '']);

    const active = clues.filter((c) => c.id === activeId)[0] || clues[0];
    const topicLettersFor = (topic: string) => {
        const others = clues.filter((c) => c.topic === topic && c.id !== active.id).map((c) => c.answer);
        const joined = others.join('');
        return joined.length >= 6 ? joined : '';
    };
    const activeTiles = React.useMemo(() => tilesFor(active, topicLettersFor(active.topic)), [active.id]);
    const solvedCount = Object.keys(solved).filter((k) => solved[k]).length;
    const celebrated = React.useRef(false);
    React.useEffect(() => {
        if (solvedCount === clues.length && !celebrated.current) {
            celebrated.current = true;
            playSound('win', Boolean(props.muted));
        }
    }, [solvedCount, clues.length, props.muted]);

    // The letters on the board, read off the tiles rather than typed in.
    const letterOf: Record<string, string> = {};
    const tileById: Record<string, Tile> = {};
    clues.forEach((c) => tilesFor(c, '').forEach((t) => { tileById[t.id] = t; }));
    activeTiles.forEach((t) => { tileById[t.id] = t; });
    Object.keys(placed).forEach((k) => {
        const tile = tileById[placed[k]];
        if (tile) letterOf[k] = tile.ch;
    });
    if (typing) Object.keys(typed).forEach((k) => { letterOf[k] = typed[k]; });

    const log = (event: LogEvent) => {
        events.current.push(event);
    };

    const accrue = () => {
        const now = Date.now();
        const a = acc.current[activeRef.current];
        if (a) a.seconds += Math.max(0, Math.round((now - clueStart.current) / 1000));
        clueStart.current = now;
    };

    const finish = React.useCallback(() => {
        if (finished.current) return;
        finished.current = true;
        accrue();
        const results: ClueResult[] = clues.map((c) => {
            const a = acc.current[c.id] || emptyAcc();
            return {
                clueId: c.id,
                solved: Boolean(solved[c.id]),
                revealed: Boolean(revealed[c.id]),
                seconds: a.seconds,
                letters: a.letters,
                wrongLetters: a.wrong,
                hints: a.hints,
                sourcesOpened: a.sources,
            };
        });
        const firstMiss = clues.filter((c) => !solved[c.id])[0];
        const session: Session = {
            carry: firstMiss
                ? { clue: cleanClueText(firstMiss.clue), answer: firstMiss.answer, from: edition.date || 'yesterday' }
                : undefined,
            date: todayISO(),
            edition: edition.id,
            seconds: Math.min(props.seconds, Math.round((Date.now() - startedAt.current) / 1000)),
            solved: results.filter((r) => r.solved).length,
            total: clues.length,
            results,
            events: events.current.slice(-220),
        };
        props.onFinish(session);
    }, [props, revealed, solved]);

    React.useEffect(() => {
        if (typing && inputRef.current) inputRef.current.focus();
    }, [typing, activeId]);

    React.useEffect(() => {
        if (sourceFor) return undefined;
        const id = window.setInterval(() => {
            setRemaining((r) => {
                if (r <= 1) {
                    // The clock stops. It never ends the round and never scolds:
                    // the grid stays open and the student finishes in their own time.
                    window.clearInterval(id);
                    return 0;
                }
                return r - 1;
            });
        }, 1000);
        return () => window.clearInterval(id);
    }, [finish, sourceFor]);

    const typeText = (raw: string) => {
        const chars = raw.toUpperCase().replace(/[^A-Z]/g, '').split('');
        if (!chars.length) return;
        const cells = clueCells[active.id];
        let idx = Math.min(cursor, cells.length - 1);
        const next = { ...typed };
        const a = acc.current[active.id];
        let anyWrong = false;
        chars.forEach((ch) => {
            if (idx >= cells.length) return;
            const key = cells[idx];
            const expected = active.answer[idx];
            const ok = ch === expected;
            next[key] = ch;
            a.letters += 1;
            if (!ok) {
                a.wrong += 1;
                anyWrong = true;
                log({ t: Date.now(), k: 'wrong', c: active.id, cell: key });
            } else {
                log({ t: Date.now(), k: 'letter', c: active.id, cell: key, ch, ok: true });
            }
            idx += 1;
        });
        setTyped(next);
        setCursor(Math.min(idx, cells.length - 1));
        setNote('');
        const letters: Record<string, string> = {};
        Object.keys(placedRef.current).forEach((k) => {
            const t = tileById[placedRef.current[k]];
            if (t) letters[k] = t.ch;
        });
        Object.keys(next).forEach((k) => { letters[k] = next[k]; });
        completeIfDone(letters);
    };

    const backspace = () => {
        const cells = clueCells[active.id];
        const idx = Math.min(cursor, cells.length - 1);
        const key = cells[idx];
        const next = { ...typed };
        if (next[key]) {
            delete next[key];
            setTyped(next);
            log({ t: Date.now(), k: 'erase', c: active.id, cell: key });
        } else if (idx > 0) {
            const prevKey = cells[idx - 1];
            delete next[prevKey];
            setTyped(next);
            setCursor(idx - 1);
            log({ t: Date.now(), k: 'erase', c: active.id, cell: prevKey });
        }
    };

    const completeIfDone = (nextLetters: Record<string, string>) => {
        const cells = clueCells[active.id];
        const done = cells.every((k, i) => (nextLetters[k] || '') === active.answer[i]);
        if (!done) return;
        setSolved((s) => ({ ...s, [active.id]: true }));
        setSourceFor(active.id);
        setPicked(null);
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        setBestCombo((b) => (nextCombo > b ? nextCombo : b));
        const fast = Date.now() - clueStart.current < 20000;
        const earned = 10 + nextCombo * 5 + (fast ? 5 : 0);
        setXp((x) => x + earned);
        setGain('+' + earned + ' XP' + (nextCombo > 1 ? '  · combo x' + nextCombo : ''));
        window.setTimeout(() => setGain(''), 1600);
        playSound('word', Boolean(props.muted));
        setNote('');
        log({ t: Date.now(), k: 'clue_solved', c: active.id });
        const nextUnsolved = clues.filter((c) => !solved[c.id] && c.id !== active.id)[0];
        if (nextUnsolved) {
            accrue();
            setActiveId(nextUnsolved.id);
        }
    };

    const placeTile = (tileId: string, key: string) => {
        const cells = clueCells[active.id];
        const idx = cells.indexOf(key);
        const tile = tileById[tileId];
        if (idx === -1 || !tile) return;
        const expected = active.answer[idx];
        const a = acc.current[active.id];
        const next = { ...placedRef.current };
        // A tile already in this cell goes back to the bank.
        delete next[key];
        // A tile used elsewhere on the board moves here.
        Object.keys(next).forEach((k) => {
            if (next[k] === tileId) delete next[k];
        });
        next[key] = tileId;
        a.letters += 1;
        if (tile.ch !== expected) {
            a.wrong += 1;
            log({ t: Date.now(), k: 'wrong', c: active.id, cell: key });
            setNote('');
        } else {
            log({ t: Date.now(), k: 'letter', c: active.id, cell: key, ch: tile.ch, ok: true });
            setNote('');
        }
        setPlaced(next);
        placedRef.current = next;
        setPicked(null);
        setPopped(key);
        playSound('snap', Boolean(props.muted));
        window.setTimeout(() => setPopped(''), 320);
        const letters: Record<string, string> = {};
        Object.keys(next).forEach((k) => {
            const t = tileById[next[k]];
            if (t) letters[k] = t.ch;
        });
        completeIfDone(letters);
    };

    const removeTile = (key: string) => {
        if (!placed[key]) return;
        const next = { ...placed };
        delete next[key];
        setPlaced(next);
        placedRef.current = next;
        log({ t: Date.now(), k: 'erase', c: active.id, cell: key });
    };

    // Drag: pointer events cover mouse and touch. A tile follows the finger and
    // drops on whatever cell is under it.
    React.useEffect(() => {
        if (!drag) return undefined;
        const move = (e: PointerEvent) => {
            if (dragRef.current) dragRef.current.moved = true;
            const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
            const cell = el && el.closest ? (el.closest('[data-cell]') as HTMLElement | null) : null;
            setDrag({ tileId: drag.tileId, x: e.clientX, y: e.clientY, over: cell ? cell.getAttribute('data-cell') : null });
        };
        const up = (e: PointerEvent) => {
            const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
            const cell = el && el.closest ? (el.closest('[data-cell]') as HTMLElement | null) : null;
            const key = cell ? cell.getAttribute('data-cell') : null;
            if (key && dragRef.current && dragRef.current.moved) placeTile(drag.tileId, key);
            dragRef.current = null;
            setDrag(null);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        return () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
        };
    }, [drag]);

    const pickCell = (key: string) => {
        const ids = cellClues[key] || [];
        if (!ids.length) return;
        if (!typing && placed[key]) {
            removeTile(key);
            return;
        }
        if (typing && ids.indexOf(active.id) >= 0) {
            setCursor(clueCells[active.id].indexOf(key));
            if (inputRef.current) inputRef.current.focus();
            return;
        }
        if (picked && ids.indexOf(active.id) >= 0) {
            placeTile(picked, key);
            return;
        }
        const current = active.id;
        const target = ids.length > 1 ? (ids.indexOf(current) >= 0 ? ids[(ids.indexOf(current) + 1) % ids.length] : ids[0]) : ids[0];
        if (target !== current) {
            accrue();
            setActiveId(target);
            log({ t: Date.now(), k: 'select_clue', c: target });
        }
    };

    const takeHint = () => {
        const cells = clueCells[active.id];
        const idx = cells.findIndex((k, i) => (letterOf[k] || '') !== active.answer[i]);
        if (idx === -1) return;
        const key = cells[idx];
        const want = active.answer[idx];
        const spare = activeTiles.filter((t) => !Object.keys(placed).some((k) => placed[k] === t.id) && t.ch === want)[0];
        if (!spare) return;
        const next = { ...placed, [key]: spare.id };
        setPlaced(next);
        placedRef.current = next;
        acc.current[active.id].hints += 1;
        log({ t: Date.now(), k: 'hint', c: active.id, cell: key, ch: want });
        setNote('One letter, no charge. Another tap if you want one.');
        const letters: Record<string, string> = {};
        Object.keys(next).forEach((k) => {
            const t = tileById[next[k]];
            if (t) letters[k] = t.ch;
        });
        completeIfDone(letters);
    };

    const showAnswer = () => {
        const cells = clueCells[active.id];
        const next = { ...placed };
        const pool = activeTiles.filter((t) => !Object.keys(placed).some((k) => placed[k] === t.id));
        cells.forEach((k, i) => {
            if (letterOf[k] === active.answer[i]) return;
            const tile = pool.filter((t) => t.ch === active.answer[i])[0];
            if (tile) {
                next[k] = tile.id;
                pool.splice(pool.indexOf(tile), 1);
            }
        });
        setPlaced(next);
        placedRef.current = next;
        setRevealed((r) => ({ ...r, [active.id]: true }));
        setSourceFor(active.id);
        log({ t: Date.now(), k: 'reveal', c: active.id });
        setNote('Here it is. On to the next one.');
        const target = clues.filter((c) => !solved[c.id] && c.id !== active.id)[0];
        if (target) {
            accrue();
            setActiveId(target.id);
        }
    };

    const openSource = (id: string) => {
        acc.current[id].sources += 1;
        setSourceFor(id);
        log({ t: Date.now(), k: 'source_opened', c: id });
    };

    const skip = () => {
        log({ t: Date.now(), k: 'abandon', c: active.id });
        const target = clues.filter((c) => !solved[c.id] && c.id !== active.id)[0];
        if (target) {
            accrue();
            setActiveId(target.id);
            setSourceFor(null);
            setPicked(null);
            setNote('Parked for now. It comes back in a week to see if it stuck.');
        }
    };

    const sourceClue = sourceFor ? clues.filter((c) => c.id === sourceFor)[0] : null;
    const low = remaining <= 60;
    const bankLeft = activeTiles.filter((t) => !Object.keys(placed).some((k) => placed[k] === t.id));
    const topicClass = 'dg-topic-' + active.topic.replace(/[^a-z_]/g, '');

    return (
        <div className={'dg-puzzle ' + topicClass}>
            <div className="dg-modebar">
                <span className="dg-modelabel">{props.modeLabel || 'Classic grid'}</span>
                <span className="dg-combo">{combo > 1 ? '⚡ combo x' + combo : combo === 1 ? '⚡ combo x1' : 'Solve two in a row for a combo'}</span>
                <span className="dg-xpbar" aria-label="Progress to the next level">
                    <span className="dg-xpfill" style={{ width: xpToNext(xp).pct + '%' }} />
                </span>
                <span className="dg-xptext">{xpToNext(xp).into}/{xpToNext(xp).need} to level {Math.floor(xp / 120) + 2}</span>
            </div>

            <div className="dg-timerbar">
                <div className="dg-timer" aria-live="polite">
                    <span className={'dg-time' + (low ? ' is-low' : '')}>{mmss(remaining)}</span>
                    <span className="dg-timelabel">{remaining === 0 ? 'time up, grid stays open' : 'left'}</span>
                </div>
                <div className="dg-progress" aria-label="Clues solved">
                    <div className="dg-progressfill" style={{ width: Math.round((solvedCount / clues.length) * 100) + '%' }} />
                </div>
                <div className="dg-count">
                    <span className="dg-streak" title="Days in a row. Miss today and it goes back to one.">&#9679; {props.streakDays || 1}-day streak</span>
                    <span className="dg-level">Level {props.level || 1}</span>
                </div>
            </div>

            <div className="dg-cluebar">
                <div className="dg-cluetop">
                    <span className="dg-clueno">{active.number} {active.dir}</span>
                    <span className="dg-cluetopic">{active.topic.replace('_', ' ')}</span>
                </div>
                {sourceClue ? (
                    <div className="dg-insource">
                        <div className="dg-sourcetop">
                            <span className="dg-badge">Source</span>
                            <span className="dg-sourceoutlet">{sourceClue.source.outlet} &middot; {sourceClue.source.date}</span>
                            <span className="dg-paused">Clock paused</span>
                        </div>
                        <p className="dg-sourcehead">{sourceClue.source.headline}</p>
                        <div className="dg-clueactions">
                            {sourceClue.source.url ? <a className="dg-btn is-ghost" href={sourceClue.source.url} target="_blank" rel="noreferrer">Read the story</a> : null}
                            <button type="button" className="dg-btn is-solid" onClick={() => { setSourceFor(null); setNote(''); }}>Next clue</button>
                        </div>
                    </div>
                ) : (
                    <p className="dg-cluetext">{cleanClueText(active.clue)} <span className="dg-len">({active.answer.length})</span></p>
                )}
                <div className="dg-clueactions" hidden={Boolean(sourceClue)}>
                    <button type="button" className="dg-btn is-ghost" onClick={takeHint}>Hint</button>
                    <button
                        type="button"
                        className="dg-btn is-ghost"
                        disabled={freezeUsed}
                        onClick={() => {
                            setFreezeUsed(true);
                            setRemaining((r) => r + 20);
                            setNote('Twenty seconds back. One of those a round.');
                        }}
                    >
                        {freezeUsed ? 'Freeze used' : 'Freeze 20s'}
                    </button>
                    <button type="button" className="dg-btn is-ghost" onClick={showAnswer}>Show answer</button>
                    <button type="button" className="dg-btn is-ghost" onClick={skip}>Leave for later</button>
                </div>
            </div>

            {props.revision ? (
                <div className="dg-revision">
                    <span className="dg-banklabel">Back from {props.revision.from}</span>
                    <p className="dg-revisionq">{props.revision.clue}</p>
                    {revisionResult === '' ? (
                        <div className="dg-qrow">
                            <input
                                className="dg-input"
                                value={revisionAnswer}
                                placeholder="What was it?"
                                onChange={(e) => setRevisionAnswer(e.target.value)}
                            />
                            <button
                                type="button"
                                className="dg-btn is-solid"
                                onClick={() => {
                                    const given = revisionAnswer.trim().toUpperCase().replace(/[^A-Z]/g, '');
                                    const want = props.revision!.answer.toUpperCase().replace(/[^A-Z]/g, '');
                                    const right = given.length > 0 && given === want;
                                    setRevisionResult(right ? 'right' : 'shown');
                                    if (right) {
                                        setXp((x) => x + 15);
                                        setGain('+15 XP \u00b7 it stuck');
                                        window.setTimeout(() => setGain(''), 1600);
                                    }
                                }}
                            >
                                Check
                            </button>
                        </div>
                    ) : (
                        <p className="dg-fine">
                            {revisionResult === 'right' ? 'Right. That one stuck.' : 'It was ' + props.revision.answer + '. No harm done.'}
                        </p>
                    )}
                </div>
            ) : null}

            <div className="dg-grid" style={{ gridTemplateColumns: 'repeat(' + gridCols + ', 1fr)' }} role="grid" aria-label="Today's crossword grid">
                {Array.from({ length: gridRows }).map((_row, r) =>
                    Array.from({ length: gridCols }).map((_col, c) => {
                        const key = cellKey(r, c);
                        const ids = cellClues[key] || [];
                        const letter = letterOf[key] || '';
                        if (!ids.length) return <div key={key} className="dg-cell is-blank" />;
                        const isActiveCell = ids.indexOf(active.id) >= 0;
                        const isSolvedCell = ids.some((id) => solved[id]);
                        const isRevealedCell = !isSolvedCell && ids.some((id) => revealed[id]);
                        const isDrop = Boolean(drag && drag.over === key);
                        const num = cellNumbers[key];
                        const cls = 'dg-cell'
                            + (isActiveCell ? ' is-in' : '')
                            + (isSolvedCell ? ' is-solved' : '')
                            + (isRevealedCell ? ' is-revealed' : '')
                            + (isDrop ? ' is-drop' : '')
                            + (popped === key ? ' is-pop' : '');
                        return (
                            <button
                                key={key}
                                type="button"
                                className={cls}
                                data-cell={key}
                                onClick={() => pickCell(key)}
                                aria-label={'Row ' + (r + 1) + ' column ' + (c + 1) + (letter ? ', ' + letter : ', empty')}
                            >
                                {num ? <span className="dg-num">{num}</span> : null}
                                <span className="dg-letter">{letter}</span>
                            </button>
                        );
                    })
                )}
            </div>

            {typing ? (
                <div className="dg-bank">
                    <div className="dg-banktop">
                        <span className="dg-banklabel">Typing &middot; {active.number} {active.dir}</span>
                        <span className="dg-bankhint">Type the answer. Backspace takes a letter back. Switch to tiles in Settings.</span>
                    </div>
                    <input
                        ref={inputRef}
                        className="dg-hiddeninput"
                        aria-label="Type your answer"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        autoComplete="off"
                        spellCheck={false}
                        value=""
                        onChange={(e) => { typeText(e.target.value || ''); }}
                        onKeyDown={(e) => {
                            if (e.key === 'Backspace') {
                                e.preventDefault();
                                backspace();
                            }
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                const target = clues.filter((c) => !solved[c.id] && c.id !== active.id)[0];
                                if (target) {
                                    accrue();
                                    setActiveId(target.id);
                                    setCursor(0);
                                }
                            }
                        }}
                    />
                </div>
            ) : null}

            {!typing ? <div className="dg-bank">
                <div className="dg-banktop">
                    <span className="dg-banklabel">
                        {active.number} {active.dir} &middot; {active.answer.length} letters + {activeTiles.length - active.answer.length} extra &middot; {bankLeft.length} tiles left
                    </span>
                    <span className="dg-bankhint">Drag a tile, or tap a tile then a square.</span>
                </div>
                <div className="dg-tiles" role="group" aria-label="Letter tiles">
                    {activeTiles.map((tile) => {
                        const onBoard = Object.keys(placed).some((k) => placed[k] === tile.id);
                        const dragging = Boolean(drag && drag.tileId === tile.id);
                        return (
                            <button
                                key={tile.id}
                                type="button"
                                className={'dg-tile' + (picked === tile.id ? ' is-picked' : '') + (onBoard ? ' is-used' : '') + (dragging ? ' is-dragging' : '')}
                                data-tile={tile.id}
                                aria-pressed={picked === tile.id}
                                onPointerDown={(e) => {
                                    if (onBoard) return;
                                    dragRef.current = { tileId: tile.id, moved: false };
                                    setDrag({ tileId: tile.id, x: e.clientX, y: e.clientY, over: null });
                                }}
                                onClick={() => {
                                    if (onBoard) return;
                                    setPicked(picked === tile.id ? null : tile.id);
                                }}
                            >
                                {tile.ch}
                            </button>
                        );
                    })}
                </div>
            </div> : null}

            {drag ? (
                <div className="dg-ghost" style={{ left: drag.x + 'px', top: drag.y + 'px' }} aria-hidden="true">
                    {tileById[drag.tileId] ? tileById[drag.tileId].ch : ''}
                </div>
            ) : null}

            {solvedCount === clues.length ? (
                <div className="dg-celebrate">
                    <span className="dg-celebrateword">Grid complete</span>
                    <p className="dg-celebrateline">
                        All {clues.length} in {mmss(props.seconds - remaining)} of your {mmss(props.seconds)}. That is {props.streakDays || 1} day{(props.streakDays || 1) === 1 ? '' : 's'} in a row, level {(props.level || 1) + 1} tomorrow.
                    </p>
                    <button type="button" className="dg-btn is-solid" onClick={finish}>See what you picked up</button>
                </div>
            ) : null}

            {gain ? <p className="dg-gain">{gain}</p> : null}
            {note ? <p className="dg-note">{note}</p> : null}
            <div className="dg-cluelists">
                <div>
                    <h3 className="dg-h3">Across</h3>
                    {clues.filter((c) => c.dir === 'across').map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            className={'dg-cluerow dg-topic-' + c.topic.replace(/[^a-z_]/g, '') + (c.id === active.id ? ' is-on' : '') + (solved[c.id] ? ' is-done' : '')}
                            onClick={() => {
                                accrue();
                                setActiveId(c.id);
                                setPicked(null);
                                openSource(c.id);
                            }}
                        >
                            <span className="dg-cluerowno">{c.number}</span>
                            <span className="dg-cluerowtext">{cleanClueText(c.clue)}</span>
                        </button>
                    ))}
                </div>
                <div>
                    <h3 className="dg-h3">Down</h3>
                    {clues.filter((c) => c.dir === 'down').map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            className={'dg-cluerow dg-topic-' + c.topic.replace(/[^a-z_]/g, '') + (c.id === active.id ? ' is-on' : '') + (solved[c.id] ? ' is-done' : '')}
                            onClick={() => {
                                accrue();
                                setActiveId(c.id);
                                setPicked(null);
                                openSource(c.id);
                            }}
                        >
                            <span className="dg-cluerowno">{c.number}</span>
                            <span className="dg-cluerowtext">{cleanClueText(c.clue)}</span>
                        </button>
                    ))}
                </div>
            </div>

            <button type="button" className="dg-btn is-solid dg-finish" onClick={finish}>Finish now</button>
        </div>
    );
}
