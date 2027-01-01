import React from 'react';
import { clues, Clue, edition, gridRows, gridCols } from './content';
import { ClueResult, LogEvent, Session, mmss, todayISO } from './logic';

type Acc = { seconds: number; letters: number; wrong: number; hints: number; sources: number };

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

function buildClueCells() {
    const map: Record<string, string[]> = {};
    clues.forEach((c) => {
        map[c.id] = cellsOf(c);
    });
    return map;
}

function buildCellClues(cells: Record<string, string[]>) {
    const map: Record<string, string[]> = {};
    clues.forEach((c) => {
        cells[c.id].forEach((k) => {
            map[k] = map[k] || [];
            if (map[k].indexOf(c.id) === -1) map[k].push(c.id);
        });
    });
    return map;
}

function buildCellNumbers() {
    const map: Record<string, number> = {};
    const seen: Record<string, boolean> = {};
    clues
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

export function Puzzle(props: { seconds: number; onFinish: (session: Session) => void }) {
    const [remaining, setRemaining] = React.useState(props.seconds);
    const [letters, setLetters] = React.useState<Record<string, string>>({});
    const [activeId, setActiveId] = React.useState<string>(clues[0].id);
    const [cursor, setCursor] = React.useState(0);
    const [solved, setSolved] = React.useState<Record<string, boolean>>({});
    const [revealed, setRevealed] = React.useState<Record<string, boolean>>({});
    const [sourceFor, setSourceFor] = React.useState<string | null>(null);
    const [note, setNote] = React.useState<string>('');

    const acc = React.useRef<Record<string, Acc>>({});
    const events = React.useRef<LogEvent[]>([]);
    const clueStart = React.useRef<number>(Date.now());
    const startedAt = React.useRef<number>(Date.now());
    const finished = React.useRef(false);
    const inputRef = React.useRef<HTMLInputElement | null>(null);
    const activeRef = React.useRef<string>(activeId);
    const lettersRef = React.useRef<Record<string, string>>({});

    clues.forEach((c) => {
        if (!acc.current[c.id]) acc.current[c.id] = emptyAcc();
    });

    activeRef.current = activeId;
    lettersRef.current = letters;

    const clueCells = React.useMemo(buildClueCells, [clues.length, clues[0] ? clues[0].id : '']);
    const cellClues = React.useMemo(() => buildCellClues(clueCells), [clueCells]);
    const cellNumbers = React.useMemo(buildCellNumbers, [clues.length, clues[0] ? clues[0].id : '']);

    const active = clues.filter((c) => c.id === activeId)[0] || clues[0];
    const solvedCount = Object.keys(solved).filter((k) => solved[k]).length;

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
        const session: Session = {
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
        if (sourceFor) return undefined;
        const id = window.setInterval(() => {
            setRemaining((r) => {
                if (r <= 1) {
                    window.clearInterval(id);
                    finish();
                    return 0;
                }
                return r - 1;
            });
        }, 1000);
        return () => window.clearInterval(id);
    }, [finish, sourceFor]);

    React.useEffect(() => {
        if (inputRef.current) inputRef.current.focus();
    }, []);

    const completeIfDone = (nextLetters: Record<string, string>) => {
        const cells = clueCells[active.id];
        const done = cells.every((k, i) => (nextLetters[k] || '') === active.answer[i]);
        if (!done) return;
        setSolved((s) => ({ ...s, [active.id]: true }));
        setSourceFor(active.id);
        setNote('');
        log({ t: Date.now(), k: 'clue_solved', c: active.id });
        const next = clues.filter((c) => c.id !== active.id && !solved[c.id] && !(c.id === active.id))[0];
        const nextUnsolved = clues.filter((c) => !solved[c.id] && c.id !== active.id)[0];
        const target = nextUnsolved || next;
        if (target) {
            accrue();
            setActiveId(target.id);
            setCursor(0);
        }
    };

    const typeText = (raw: string) => {
        const chars = raw.toUpperCase().replace(/[^A-Z]/g, '').split('');
        if (!chars.length) return;
        const cells = clueCells[active.id];
        let idx = Math.min(cursor, cells.length - 1);
        const next = { ...letters };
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
                // The mistyped character is counted, never stored.
                log({ t: Date.now(), k: 'wrong', c: active.id, cell: key });
            } else {
                log({ t: Date.now(), k: 'letter', c: active.id, cell: key, ch, ok: true });
            }
            idx += 1;
        });
        setLetters(next);
        setCursor(Math.min(idx, cells.length - 1));
        setNote(anyWrong ? 'Not that letter at this square. Keep going.' : '');
        completeIfDone(next);
    };

    const backspace = () => {
        const cells = clueCells[active.id];
        const idx = Math.min(cursor, cells.length - 1);
        const key = cells[idx];
        if (letters[key]) {
            const next = { ...letters };
            delete next[key];
            setLetters(next);
            log({ t: Date.now(), k: 'erase', c: active.id, cell: key });
        } else if (idx > 0) {
            const prevKey = cells[idx - 1];
            const next = { ...letters };
            delete next[prevKey];
            setLetters(next);
            setCursor(idx - 1);
            log({ t: Date.now(), k: 'erase', c: active.id, cell: prevKey });
        }
    };

    const pickCell = (key: string) => {
        const ids = cellClues[key] || [];
        if (!ids.length) return;
        const current = active.id;
        const target = ids.length > 1 ? (ids.indexOf(current) >= 0 ? ids[(ids.indexOf(current) + 1) % ids.length] : ids[0]) : ids[0];
        if (target !== current) {
            accrue();
            setActiveId(target);
            setCursor(clueCells[target].indexOf(key));
            log({ t: Date.now(), k: 'select_clue', c: target });
        } else {
            setCursor(clueCells[current].indexOf(key));
        }
        if (inputRef.current) inputRef.current.focus();
    };

    const takeHint = () => {
        const cells = clueCells[active.id];
        const idx = cells.findIndex((k, i) => (letters[k] || '') !== active.answer[i]);
        if (idx === -1) return;
        const key = cells[idx];
        const next = { ...letters, [key]: active.answer[idx] };
        setLetters(next);
        acc.current[active.id].hints += 1;
        log({ t: Date.now(), k: 'hint', c: active.id, cell: key, ch: active.answer[idx] });
        setNote('One letter revealed. Hints are recorded in your own log.');
        setCursor(Math.min(idx + 1, cells.length - 1));
        completeIfDone(next);
    };

    const showAnswer = () => {
        const cells = clueCells[active.id];
        const next = { ...letters };
        cells.forEach((k, i) => {
            next[k] = active.answer[i];
        });
        setLetters(next);
        setRevealed((r) => ({ ...r, [active.id]: true }));
        setSourceFor(active.id);
        log({ t: Date.now(), k: 'reveal', c: active.id });
        setNote('Answer shown. This clue does not count as solved.');
        const target = clues.filter((c) => !solved[c.id] && c.id !== active.id)[0];
        if (target) {
            accrue();
            setActiveId(target.id);
            setCursor(0);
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
            setCursor(0);
            setSourceFor(null);
            setNote('Clue left for later. It comes back as a revision question on ' + 'the seventh day.');
        }
    };

    const sourceClue = sourceFor ? clues.filter((c) => c.id === sourceFor)[0] : null;
    const low = remaining <= 60;

    return (
        <div className="dg-puzzle">
            <div className="dg-timerbar">
                <div className="dg-timer" aria-live="polite">
                    <span className={'dg-time' + (low ? ' is-low' : '')}>{mmss(remaining)}</span>
                    <span className="dg-timelabel">left</span>
                </div>
                <div className="dg-progress" aria-label="Clues solved">
                    <div className="dg-progressfill" style={{ width: Math.round((solvedCount / clues.length) * 100) + '%' }} />
                </div>
                <div className="dg-count">{solvedCount} of {clues.length}</div>
            </div>

            <div className="dg-cluebar">
                <div className="dg-cluetop">
                    <span className="dg-clueno">{active.number} {active.dir}</span>
                    <span className="dg-cluetopic">{active.topic}</span>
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
                    <p className="dg-cluetext">{active.clue} <span className="dg-len">({active.answer.length})</span></p>
                )}
                <div className="dg-clueactions" hidden={Boolean(sourceClue)}>
                    <button type="button" className="dg-btn is-ghost" onClick={takeHint}>Reveal a letter</button>
                    <button type="button" className="dg-btn is-ghost" onClick={showAnswer}>Show answer</button>
                    <button type="button" className="dg-btn is-ghost" onClick={skip}>Leave for later</button>
                </div>
            </div>

            <div className="dg-grid" style={{ gridTemplateColumns: 'repeat(' + gridCols + ', 1fr)' }} role="grid" aria-label="Today's crossword grid">
                {Array.from({ length: gridRows }).map((_row, r) =>
                    Array.from({ length: gridCols }).map((_col, c) => {
                        const key = cellKey(r, c);
                        const ids = cellClues[key] || [];
                        const letter = letters[key] || '';
                        if (!ids.length) return <div key={key} className="dg-cell is-blank" />;
                        const isActiveCell = ids.indexOf(active.id) >= 0;
                        const isSolvedCell = ids.some((id) => solved[id]);
                        const isRevealedCell = !isSolvedCell && ids.some((id) => revealed[id]);
                        const num = cellNumbers[key];
                        const cls = 'dg-cell' + (isActiveCell ? ' is-in' : '') + (isSolvedCell ? ' is-solved' : '') + (isRevealedCell ? ' is-revealed' : '');
                        return (
                            <button
                                key={key}
                                type="button"
                                className={cls}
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

            <input
                ref={inputRef}
                className="dg-hiddeninput"
                aria-label="Type your answer"
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                value=""
                onChange={(e) => {
                    typeText(e.target.value || '');
                }}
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

            {note ? <p className="dg-note">{note}</p> : null}
            <div className="dg-cluelists">
                <div>
                    <h3 className="dg-h3">Across</h3>
                    {clues.filter((c) => c.dir === 'across').map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            className={'dg-cluerow' + (c.id === active.id ? ' is-on' : '') + (solved[c.id] ? ' is-done' : '')}
                            onClick={() => {
                                accrue();
                                setActiveId(c.id);
                                setCursor(0);
                                openSource(c.id);
                            }}
                        >
                            <span className="dg-cluerowno">{c.number}</span>
                            <span className="dg-cluerowtext">{c.clue}</span>
                        </button>
                    ))}
                </div>
                <div>
                    <h3 className="dg-h3">Down</h3>
                    {clues.filter((c) => c.dir === 'down').map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            className={'dg-cluerow' + (c.id === active.id ? ' is-on' : '') + (solved[c.id] ? ' is-done' : '')}
                            onClick={() => {
                                accrue();
                                setActiveId(c.id);
                                setCursor(0);
                                openSource(c.id);
                            }}
                        >
                            <span className="dg-cluerowno">{c.number}</span>
                            <span className="dg-cluerowtext">{c.clue}</span>
                        </button>
                    ))}
                </div>
            </div>

            <button type="button" className="dg-btn is-solid dg-finish" onClick={finish}>Finish now</button>
        </div>
    );
}
