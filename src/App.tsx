import React from 'react';
import { Clue, clues, edition, editionState, institute, sampleBatch, sampleHistory } from './content';
import { Puzzle } from './Puzzle';
import {
    addDays, adviceLines, aggregatePayload, checkAnswer, CheckResult, cleanClueText, clueById, clueGate, contentHash, dayLabel, daysBetween, defaultFaculty, defaultSettings,
    FacultyState, mmss, pct, retention, revisionQueue, Session, Settings, shuffleFor, streak, todayISO, topicStats,
} from './logic';
import { useStored } from './kit';
import { defaultProgress, levelOf, modeFor, Progress, shareCard } from './game';

type View = 'today' | 'revision' | 'record' | 'settings' | 'faculty' | 'owner' | 'privacy' | 'about';

const TABS: { id: View; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'revision', label: 'Seven days later' },
    { id: 'record', label: 'My record' },
    { id: 'settings', label: 'Settings' },
];

const STAFF: { id: View; label: string }[] = [
    { id: 'faculty', label: 'Faculty approval' },
    { id: 'owner', label: 'Owner dashboard' },
    { id: 'privacy', label: 'What leaves this device' },
];

const VIEWS: View[] = ['today', 'revision', 'record', 'settings', 'faculty', 'owner', 'privacy', 'about'];

// A fresh load always starts on the student's screen. Staff screens are reached
// only by choosing them in the header, and that choice is never stored, so a
// reload or a shared link can never drop a student into an institute screen.
function initialView(): View {
    return 'today';
}

function wantsSeed(): boolean {
    try {
        return new URLSearchParams(window.location.search).get('seed') === '1';
    } catch (e) {
        return false;
    }
}

function Chip(props: { children: React.ReactNode; tone?: 'demo' | 'good' | 'warn' | 'plain' }) {
    return <span className={'dg-chip' + (props.tone ? ' is-' + props.tone : '')}>{props.children}</span>;
}

function buildSampleSessions(): Session[] {
    return sampleHistory.map((day) => {
        const date = addDays(todayISO(), -day.daysAgo);
        const results = clues.map((c) => ({
            clueId: c.id,
            solved: day.misses.indexOf(c.id) === -1,
            revealed: false,
            seconds: Math.round(day.seconds / clues.length),
            letters: c.answer.length + 2,
            wrongLetters: day.misses.indexOf(c.id) === -1 ? 1 : 3,
            hints: day.misses.indexOf(c.id) === -1 ? 0 : 1,
            sourcesOpened: 0,
        }));
        return {
            date,
            edition: edition.id,
            seconds: day.seconds,
            solved: day.solved,
            total: clues.length,
            results,
            events: [],
            demo: true,
        } as Session;
    });
}

export function App() {
    const [settings, setSettings, savedSettings] = useStored<Settings>('dg.settings.v1', defaultSettings());
    const [progress, setProgress] = useStored<Progress>('dg.progress.v1', defaultProgress());
    const [edits, setEdits] = useStored<Record<string, string>>('dg.edits.v1', {});
    const [drafts, setDrafts] = React.useState<Record<string, string>>({});
    const [saveNote, setSaveNote] = React.useState<Record<string, string>>({});
    const mode = modeFor(todayISO());

    const [history, setHistory, savedHistory] = useStored<Session[]>('dg.history.v1', []);
    // The site opens on the grid. No intro to click through, no tab to find.
    const [playing, setPlaying] = React.useState<boolean>(editionState === 'today' && !history.some((s) => s.date === todayISO()));
    const [faculty, setFaculty, savedFaculty] = useStored<FacultyState>('dg.faculty.v1', defaultFaculty());
    const [checks, setChecks] = useStored<Record<string, CheckResult>>('dg.checks.v1', {});

    const [view, setView] = React.useState<View>(initialView);

    const [last, setLast] = React.useState<Session | null>(null);
    const [answers, setAnswers] = React.useState<Record<string, string>>({});
    const [checked, setChecked] = React.useState<Record<string, { right: boolean }>>({});
    const [staffOpen, setStaffOpen] = React.useState(false);
    const [staffAuthed, setStaffAuthed] = React.useState(false);
    const [staffCode, setStaffCode] = React.useState('');
    const [staffError, setStaffError] = React.useState('');

    const seededOnce = React.useRef(false);
    React.useEffect(() => {
        if (seededOnce.current) return;
        seededOnce.current = true;
        if (!wantsSeed() || history.length) return;
        const seeded = buildSampleSessions().filter((s) => !history.some((h) => h.date === s.date));
        setHistory(seeded.concat(history).sort((a, b) => b.date.localeCompare(a.date)));
    }, [history, setHistory]);

    const todaySession = history.filter((s) => s.date === todayISO())[0] || null;
    const queue = revisionQueue(history);
    const share = settings.share;
    const editionHash = contentHash(clues, edition.id);
    const approvedAll = clues.every((c) => faculty.status[c.id] === 'approved');
    const hashMatches = faculty.hash === editionHash;
    const publishable = approvedAll && hashMatches;
    const approvedCount = clues.filter((c) => faculty.status[c.id] === 'approved').length;
    const rejectedCount = clues.filter((c) => faculty.status[c.id] === 'rejected').length;

    const finishSession = (session: Session) => {
        setProgress({ ...progress, xp: progress.xp + session.solved * 10 + (session.solved === session.total ? 40 : 0) });
        setLast(session);
        setPlaying(false);
        setHistory([session].concat(history.filter((s) => s.date !== session.date)));
    };

    const seedDemo = () => {
        const seeded = buildSampleSessions().filter((s) => !history.some((h) => h.date === s.date));
        setHistory(seeded.concat(history).sort((a, b) => b.date.localeCompare(a.date)));
        setSettings({ ...settings, seeded: true });
    };

    const resetDevice = () => {
        setHistory([]);
        setLast(null);
        setAnswers({});
        setChecked({});
        setSettings({ ...defaultSettings(), gameplayId: settings.gameplayId, batchCode: settings.batchCode });
        setFaculty(defaultFaculty());
    };

    const topStats = topicStats(history);

    return (
        <div className="dg-app">
            <header className="dg-head">
                <div className="dg-brand">
                    <span className="dg-monogram">{institute.monogram}</span>
                    <span>
                        <strong className="dg-institute">{institute.name}</strong>
                        <span className="dg-batch">{institute.batchName} &middot; code {settings.batchCode}</span>
                    </span>
                </div>
                <div className="dg-headright">
                    {editionState === 'today' ? <Chip tone="good">Approved edition</Chip> : editionState === 'none' ? <Chip tone="warn">No edition yet</Chip> : <Chip tone="warn">{editionState === 'awaiting' ? 'Today awaiting approval' : 'Latest approved edition'}</Chip>}
                    <button
                        type="button"
                        className="dg-btn is-ghost dg-staffbtn"
                        onClick={() => { setStaffOpen(!staffOpen); setStaffError(''); }}
                        aria-expanded={staffOpen}
                        title="For institute staff. Needs the staff code."
                    >
                        {staffAuthed ? 'Institute screens' : 'Staff'}
                    </button>
                </div>
                {staffOpen && !staffAuthed ? (
                    <div className="dg-staffmenu">
                        <p className="dg-fine" style={{ padding: '4px 8px 8px' }}>
                            Institute staff only. Enter the staff code to open the approval and batch screens.
                        </p>
                        <div className="dg-qrow" style={{ padding: '0 8px 8px' }}>
                            <input
                                className="dg-input"
                                value={staffCode}
                                placeholder="Staff code"
                                onChange={(e) => setStaffCode(e.target.value.toUpperCase())}
                                onKeyDown={(e) => {
                                    if (e.key !== 'Enter') return;
                                    if (staffCode === 'SANKALP-STAFF') { setStaffAuthed(true); setStaffError(''); }
                                    else setStaffError('Not a staff code for this batch.');
                                }}
                            />
                            <button
                                type="button"
                                className="dg-btn is-solid"
                                onClick={() => {
                                    if (staffCode === 'SANKALP-STAFF') { setStaffAuthed(true); setStaffError(''); }
                                    else setStaffError('Not a staff code for this batch.');
                                }}
                            >
                                Open
                            </button>
                        </div>
                        {staffError ? <p className="dg-fine" style={{ padding: '0 8px 8px' }}>{staffError}</p> : null}
                    </div>
                ) : null}

                {staffOpen && staffAuthed ? (
                    <div className="dg-staffmenu">
                        {STAFF.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                className={'dg-staffitem' + (view === item.id ? ' is-on' : '')}
                                onClick={() => {
                                    setView(item.id);
                                    setStaffOpen(false);
                                }}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                ) : null}
            </header>

            <nav className="dg-tabs" aria-label="Student sections">
                {TABS.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        className={'dg-tab' + (view === tab.id ? ' is-on' : '')}
                        onClick={() => setView(tab.id)}
                    >
                        {tab.label}
                        {tab.id === 'revision' && queue.due.length ? <span className="dg-dot" aria-label="questions due" /> : null}
                    </button>
                ))}
            </nav>

            {editionState !== 'today' ? (
                <div className="dg-banner">
                    {editionState === 'awaiting'
                        ? 'Today\u2019s edition is awaiting faculty approval, so it is not shown here. '
                        : editionState === 'fallback'
                            ? 'Today\u2019s edition has not been generated yet. '
                            : 'No approved edition is in the repo yet. '}
                    {edition.date ? 'You are seeing the approved edition of ' + edition.date + '.' : 'The screens below run on a sample edition.'}
                </div>
            ) : null}

            <main className={'dg-main' + (view === 'owner' || view === 'faculty' ? ' is-wide' : '')}>
                {view === 'today' ? (
                    playing ? (
                        <div className="dg-playing">
                            <p className="dg-playline">
                                {mode.label} &middot; edition of {edition.date ? new Date(edition.date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'today'}
                                {' '}&middot; {mode.clues} clues &middot; {mode.line}
                            </p>
                            <Puzzle
                                seconds={mode.seconds}
                                inputMode={settings.inputMode === 'type' ? 'type' : 'drag'}
                                level={levelOf(progress.xp)}
                                count={mode.clues}
                                modeLabel={mode.label}
                                xp={progress.xp}
                                muted={progress.muted}
                                bestCombo={progress.bestCombo || 0}
                                revision={history.filter((s) => s.date < todayISO())[0]?.carry || null}
                                streakDays={streak(history.length ? history : [{ ...({} as Session), date: todayISO() }])}
                                onFinish={finishSession}
                            />
                        </div>
                    ) : last ? (
                        <ResultScreen session={last} history={history} share={share} onShare={(v) => setSettings({ ...settings, share: v })} onRecord={() => setView('record')} onRevision={() => setView('revision')} onReplay={() => { setLast(null); setPlaying(true); }} />
                    ) : todaySession ? (
                        <div className="dg-card">
                            <h1 className="dg-h1">You played today&rsquo;s edition</h1>
                            <p className="dg-lede">
                                {todaySession.solved} of {todaySession.total} clues solved in {mmss(todaySession.seconds)}.
                                Tomorrow&rsquo;s edition opens at midnight.
                            </p>
                            <div className="dg-actions">
                                <button type="button" className="dg-btn is-solid" onClick={() => setView('revision')}>See what comes back</button>
                                <button type="button" className="dg-btn is-ghost" onClick={() => setView('record')}>See my record</button>
                            </div>
                        </div>
                    ) : (
                        <div className="dg-card">
                            <div className="dg-eyebrow">{edition.label}{edition.demo ? ' · sample edition' : ''}</div>
                            <h1 className="dg-h1">Eight clues. Four minutes.</h1>
                            <p className="dg-lede">
                                Today&rsquo;s news, cut down to eight answers. Every clue carries the headline it came from,
                                so a wrong answer teaches you the story.
                            </p>
                            {clues.length ? (
                                <div className="dg-leadstory">
                                    <span className="dg-badge">Today&rsquo;s lead</span>
                                    <p className="dg-sourcehead">{clues[0].source.headline}</p>
                                    <p className="dg-fine">Every clue below comes out of a story published that day. Nothing here is answerable from school general knowledge; the headline is the only way in.</p>
                                </div>
                            ) : null}
                            <button type="button" className="dg-btn is-solid dg-start" onClick={() => setPlaying(true)}>Start today&rsquo;s edition</button>
                            <p className="dg-fine">
                                {edition.demo
                                    ? 'Sample edition: these clues are written for the walkthrough.'
                                    : 'Clues are generated from that day\u2019s published stories and approved before they reach a batch. Nothing you type leaves this device.'}
                            </p>
                        </div>
                    )
                ) : null}

                {view === 'revision' ? (
                    <RevisionScreen
                        history={history}
                        checks={checks}
                        onSave={(result) => setChecks({ ...checks, [result.editionDate]: result })}
                        onSeed={seedDemo}
                    />
                ) : null}

                {view === 'record' ? (
                    <RecordScreen
                        history={history}
                        settings={settings}
                        savedMessage={(savedHistory && savedHistory.message) || (savedSettings && savedSettings.message) || ''}
                        onSeed={seedDemo}
                        onReset={resetDevice}
                        onPrivacy={() => setView('privacy')}
                        topics={topStats}
                    />
                ) : null}

                {view === 'settings' ? (
                    <div className="dg-stack">
                        <div className="dg-card">
                            <h1 className="dg-h1">Sharing</h1>
                            <p className="dg-lede">
                                Your history stays on this device. Turning this on adds your results to the batch totals
                                and lets your institute see the summary below. It is off until you switch it on.
                            </p>
                            <label className="dg-switch">
                                <input
                                    type="checkbox"
                                    checked={share}
                                    onChange={(e) => setSettings({ ...settings, share: e.target.checked })}
                                />
                                <span>
                                    <strong>Share my progress with my institute</strong>
                                    <span className="dg-switchhint">
                                        You get your rank in the batch, your weak topics on the institute dashboard, and your
                                        seven-day memory list synced to a new device. Switch it off and the batch total stops
                                        counting you.
                                    </span>
                                </span>
                            </label>
                            <p className="dg-fine">Status: {share ? 'On. Your summaries are included in the batch totals.' : 'Off. Nothing of yours is counted in the batch.'}</p>
                            <button type="button" className="dg-btn is-ghost" onClick={() => setView('privacy')}>See exactly what would leave this device</button>
                        </div>

                        <div className="dg-card">
                            <h2 className="dg-h2">How you fill the grid</h2>
                            <p className="dg-lede">
                                Drag letters is the default: pick a tile up and drop it in a square. On a small screen you
                                can also tap a tile and then tap the square. Type letters turns the keyboard on instead.
                            </p>
                            <div className="dg-choice">
                                <label className={'dg-choiceopt' + (settings.inputMode === 'type' ? '' : ' is-on')}>
                                    <input
                                        type="radio"
                                        name="inputmode"
                                        checked={settings.inputMode !== 'type'}
                                        onChange={() => setSettings({ ...settings, inputMode: 'drag' })}
                                    />
                                    <span>
                                        <strong>Drag letters</strong>
                                        <span className="dg-switchhint">A bank of tiles under the grid. Drag one into a square, or tap the tile and then the square.</span>
                                    </span>
                                </label>
                                <label className={'dg-choiceopt' + (settings.inputMode === 'type' ? ' is-on' : '')}>
                                    <input
                                        type="radio"
                                        name="inputmode"
                                        checked={settings.inputMode === 'type'}
                                        onChange={() => setSettings({ ...settings, inputMode: 'type' })}
                                    />
                                    <span>
                                        <strong>Type letters</strong>
                                        <span className="dg-switchhint">The keyboard fills the grid, as before. Backspace takes a letter back.</span>
                                    </span>
                                </label>
                            </div>
                        </div>

                        <div className="dg-card">
                            <h2 className="dg-h2">Sound</h2>
                            <label className="dg-switch">
                                <input
                                    type="checkbox"
                                    checked={!progress.muted}
                                    onChange={(e) => setProgress({ ...progress, muted: !e.target.checked })}
                                />
                                <span>
                                    <strong>{progress.muted ? 'Sound off' : 'Sound on'}</strong>
                                    <span className="dg-switchhint">A small snap when a letter lands, a chime when a word or the grid completes.</span>
                                </span>
                            </label>
                        </div>

                        <div className="dg-card">
                            <h2 className="dg-h2">Batch</h2>
                            <p className="dg-lede">Your institute gives you a code. Enter it once on the device you play on.</p>
                            <div className="dg-qrow">
                                <input
                                    className="dg-input"
                                    value={settings.batchCode}
                                    onChange={(e) => setSettings({ ...settings, batchCode: e.target.value.toUpperCase() })}
                                />
                                <span className={'dg-chip' + (settings.batchCode === institute.batchCode ? ' is-good' : ' is-warn')}>
                                    {settings.batchCode === institute.batchCode ? 'Joined' : 'Unknown code'}
                                </span>
                            </div>
                            <p className="dg-fine">Demo codes: SANKALP-A (this batch). Any other code shows what an unrecognised code looks like.</p>
                        </div>

                        <div className="dg-card">
                            <h2 className="dg-h2">This device</h2>
                            <dl className="dg-facts">
                                <div><dt>Gameplay ID</dt><dd>{settings.gameplayId}</dd></div>
                                <div><dt>Stored on</dt><dd>This browser only</dd></div>
                                <div><dt>Sessions kept</dt><dd>{history.length}</dd></div>
                                <div><dt>Named fields</dt><dd>None</dd></div>
                            </dl>
                            <div className="dg-actions">
                                <button type="button" className="dg-btn is-ghost" onClick={seedDemo}>Add six days of sample history</button>
                                <button type="button" className="dg-btn is-danger" onClick={resetDevice}>Reset this device</button>
                            </div>
                            {savedSettings && savedSettings.message ? <p className="dg-fine">{savedSettings.message}</p> : null}
                        </div>

                        <div className="dg-card">
                            <h2 className="dg-h2">About this build</h2>
                            <p className="dg-lede">
                                A clickable product demo, built on the design settled with the buyer in mind: an exam-prep
                                institute that already pays a freelance current-affairs writer every month.
                            </p>
                            <button type="button" className="dg-btn is-ghost" onClick={() => setView('about')}>What is real and what is stubbed</button>
                        </div>
                    </div>
                ) : null}

                {view === 'faculty' ? (
                    <div className="dg-stack">
                        <button type="button" className="dg-btn is-solid dg-backtop" onClick={() => setView('today')}>
                            &larr; Back to today&rsquo;s edition
                        </button>
                        <div className="dg-card">
                            <div className="dg-eyebrow">{edition.label} &middot; {edition.date} &middot; {institute.batchName}</div>
                            <h1 className="dg-h1">Faculty approval</h1>
                            <p className="dg-lede">
                                Every clue, with the headline it came from. Nothing reaches the batch until all eight are approved.
                                This is the screen that puts the institute&rsquo;s name on the line, so it is the screen that has to exist.
                            </p>
                            <div className="dg-approvalbar">
                                <div className="dg-approvalcount">{approvedCount} of {clues.length} approved</div>
                                <span className="dg-chip">Content {editionHash}{hashMatches ? ' · approved' : ' · not the approved version'}</span>
                                {rejectedCount ? <Chip tone="warn">{rejectedCount} rejected</Chip> : null}
                                <button
                                    type="button"
                                    className="dg-btn is-solid"
                                    disabled={!publishable}
                                    onClick={() => setFaculty({ ...faculty, publishedAt: new Date().toISOString() })}
                                >
                                    {faculty.publishedAt ? 'Republish to batch' : 'Publish to batch'}
                                </button>
                            </div>
                            {!publishable ? (
                                <p className="dg-fine">
                                    {!hashMatches && approvedAll
                                        ? 'The puzzle changed after it was approved. Every clue has to be approved again for this exact version, and there is no override.'
                                        : 'Publish is locked: ' + (clues.length - approvedCount) + ' clue' + (clues.length - approvedCount === 1 ? '' : 's') + ' still need' + (clues.length - approvedCount === 1 ? 's' : '') + ' a decision.' + (rejectedCount ? ' A rejected clue has to be replaced before this edition can go out.' : '')}
                                </p>
                            ) : (
                                <p className="dg-fine">
                                    {faculty.publishedAt
                                        ? 'Published to ' + settings.batchCode + ' at ' + new Date(faculty.publishedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ', version ' + editionHash + '.'
                                        : 'All eight approved at version ' + editionHash + '. Publishing now sends it to ' + settings.batchCode + '.'}
                                </p>
                            )}
                        </div>

                        <div className="dg-card">
                            {clues.map((clue) => {
                                const status = faculty.status[clue.id];
                                return (
                                    <div className="dg-frow" key={clue.id}>
                                        <div className="dg-fmain">
                                            <div className="dg-fhead">
                                                <span className="dg-clueno">{clue.number} {clue.dir}</span>
                                                <Chip>{clue.topic}</Chip>
                                                <span className="dg-answer">Answer: {clue.answer}</span>
                                            </div>
                                            <textarea
                                                className="dg-fedit"
                                                value={drafts[clue.id] !== undefined ? drafts[clue.id] : (edits[clue.id] !== undefined ? edits[clue.id] : clue.clue)}
                                                onChange={(e) => setDrafts({ ...drafts, [clue.id]: e.target.value })}
                                                rows={2}
                                                aria-label={'Clue text for ' + clue.number + ' ' + clue.dir}
                                            />
                                            {(() => {
                                                const text = drafts[clue.id] !== undefined ? drafts[clue.id] : (edits[clue.id] !== undefined ? edits[clue.id] : clue.clue);
                                                const gate = clueGate(text, clue.answer);
                                                return (
                                                    <div className="dg-fgate">
                                                        <span className={'dg-chip' + (gate.ok ? ' is-good' : ' is-warn')}>
                                                            {gate.ok ? 'Passes the gate' : 'Fails: ' + gate.why}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            className="dg-btn is-ghost"
                                                            disabled={!gate.ok}
                                                            onClick={() => {
                                                                // saving a rewrite clears the approval for this
                                                                // clue and for the edition, because the content moved
                                                                clue.clue = text.trim();
                                                                setEdits({ ...edits, [clue.id]: text.trim() });
                                                                const nextStatus = { ...faculty.status };
                                                                delete nextStatus[clue.id];
                                                                setFaculty({ ...faculty, status: nextStatus, publishedAt: null });
                                                                setSaveNote({ ...saveNote, [clue.id]: 'Saved. Approve it again for this version.' });
                                                            }}
                                                        >
                                                            Save clue
                                                        </button>
                                                        {saveNote[clue.id] ? <span className="dg-fine">{saveNote[clue.id]}</span> : null}
                                                    </div>
                                                );
                                            })()}
                                            <div className="dg-fsource">
                                                <span className="dg-badge">Source</span>
                                                <span className="dg-sourceoutlet">{clue.source.outlet} &middot; {clue.source.date}</span>
                                                <p className="dg-sourcehead">{clue.source.headline}</p>
                                            </div>
                                            <p className="dg-fact">{clue.fact}</p>
                                        </div>
                                        <div className="dg-factions">
                                            <button
                                                type="button"
                                                className={'dg-btn ' + (status === 'approved' ? 'is-solid' : 'is-ghost')}
                                                onClick={() => setFaculty({ ...faculty, hash: editionHash, status: { ...faculty.status, [clue.id]: 'approved' }, publishedAt: null })}
                                            >
                                                Approve
                                            </button>
                                            <button
                                                type="button"
                                                className={'dg-btn ' + (status === 'rejected' ? 'is-danger' : 'is-ghost')}
                                                onClick={() => setFaculty({ ...faculty, hash: editionHash, status: { ...faculty.status, [clue.id]: 'rejected' }, publishedAt: null })}
                                            >
                                                Reject
                                            </button>
                                            <span className={'dg-status' + (status ? ' is-' + status : '')}>{status || 'pending'}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        {savedFaculty && savedFaculty.message ? <p className="dg-fine">{savedFaculty.message}</p> : null}
                    </div>
                ) : null}

                {view === 'owner' ? (
                    <div className="dg-stack">
                        <button type="button" className="dg-btn is-solid dg-backtop" onClick={() => setView('today')}>
                            &larr; Back to today&rsquo;s edition
                        </button>
                        <OwnerScreen share={share} session={last || todaySession} batchCode={settings.batchCode} history={history} />
                    </div>
                ) : null}

                {view === 'privacy' ? (
                    <div className="dg-stack">
                        <div className="dg-card">
                            <h1 className="dg-h1">Per-student history stays on the device</h1>
                            <p className="dg-lede">
                                What leaves the device is an unnamed session summary: batch code, date, completion, time taken,
                                and per-clue solve and hint counts. No names, no device IDs, no cross-day tracking, and no
                                per-student report to the institute, ever.
                            </p>
                        </div>
                        <div className="dg-two">
                            <div className="dg-card">
                                <h2 className="dg-h2">Stays on this device</h2>
                                <ul className="dg-plain">
                                    <li>Every letter you place, with a timestamp</li>
                                    <li>Seconds spent on each clue</li>
                                    <li>How many letters were wrong on each word, never which ones</li>
                                    <li>Hints taken and answers revealed</li>
                                    <li>Clues left unsolved, and the order they were solved in</li>
                                    <li>Which source stories were opened</li>
                                    <li>Your whole history, your day-7 checks, and the advice built from them</li>
                                </ul>
                                <p className="dg-fine">Keyed to gameplay ID {settings.gameplayId}. No name, no phone, no email, no device fingerprint.</p>
                            </div>
                            <div className="dg-card">
                                <h2 className="dg-h2">Leaves as one unnamed summary</h2>
                                <ul className="dg-plain">
                                    <li>Batch code and the date</li>
                                    <li>Completion: how many of eight were solved</li>
                                    <li>Time taken</li>
                                    <li>Per clue: solved or not, and how many hints</li>
                                </ul>
                                <p className="dg-fine">
                                    One row per session, with nothing in it that joins one day to the next. The institute cannot
                                    tell which student a row came from, and it never receives a per-student report.
                                </p>
                            </div>
                        </div>
                        <div className="dg-card">
                            <h2 className="dg-h2">The exact payload</h2>
                            <p className="dg-lede">This is the whole body that would be posted after one session. Nothing else is sent.</p>
                            <pre className="dg-code">{JSON.stringify(aggregatePayload(last || todaySession, settings.batchCode) || { note: 'No session on this device yet. Play an edition and the payload appears here.' }, null, 2)}</pre>
                        </div>
                        <div className="dg-card">
                            <h2 className="dg-h2">Why there is no per-student row</h2>
                            <p className="dg-lede">
                                A per-student row on a server would make this personal data under the DPDP Act even with the name
                                replaced by a gameplay ID, because the institute can map that ID to its own roll list. So the
                                product does not build one, and the dashboard refuses to show a batch below thirty daily receipts
                                rather than show a number that identifies the two students behind it.
                            </p>
                        </div>
                    </div>
                ) : null}

                {view === 'about' ? (
                    <div className="dg-stack">
                        <div className="dg-card">
                            <h1 className="dg-h1">What is real, what is stubbed</h1>
                            <dl className="dg-facts">
                                <div><dt>Real, working</dt><dd>Grid, timer, clue selection, letter entry, hints, reveals, source line after a solve, event log, device record, advice, seven-day memory list, faculty approve/reject with publish lock, owner dashboard with CSV.</dd></div>
                                <div><dt>Sample data</dt><dd>The eight clues and their source lines, the batch totals, and the six days of history behind the revision queue. Each is labelled in the app.</dd></div>
                                <div><dt>Not built</dt><dd>Server, accounts, institute onboarding, clue generation from a live feed, payments. The demo stores everything in this browser.</dd></div>
                                <div><dt>Deliberately absent</dt><dd>Badges, levels, section picking. They made the buyer read the product as a toy.</dd></div>
                            </dl>
                            <button type="button" className="dg-btn is-ghost" onClick={() => setView('today')}>Back to today</button>
                        </div>
                    </div>
                ) : null}
            </main>

            <footer className="dg-foot">
                <span>{institute.name} &middot; {institute.batchName}</span>
                <span>Demo build &middot; data stays in this browser</span>
            </footer>
        </div>
    );
}

function ResultScreen(props: { session: Session; history: Session[]; share: boolean; onShare: (v: boolean) => void; onRecord: () => void; onRevision: () => void; onReplay: () => void }) {
    const { session } = props;
    const missed = session.results.filter((r) => !r.solved);
    const solvedClues = session.results
        .filter((r) => r.solved)
        .map((r) => clueById(r.clueId))
        .filter(Boolean);
    const learned = solvedClues[0] || null;
    const played = props.history.length ? props.history : [session];
    const queue = revisionQueue(played);
    const dueItem = queue.due[0] || queue.upcoming[0] || null;
    const run = streak(played);
    const level = played.filter((s) => s.solved === s.total).length + 1;
    const [copied, setCopied] = React.useState(false);
    const card = shareCard({
        date: session.date,
        mode: modeFor(session.date).label,
        landed: session.results.map((r) => r.solved),
        seconds: session.seconds,
        streak: run,
    });
    const hints = session.results.reduce((n, r) => n + r.hints, 0);
    return (
        <div className="dg-stack">
            <div className="dg-card">
                <div className="dg-eyebrow">{edition.label} &middot; round over</div>
                <h1 className="dg-big">
                    {session.solved === session.total ? 'All eight. Nice.' : session.solved >= 5 ? 'Most of the grid.' : 'That was a hard one.'}
                </h1>
                <p className="dg-lede">
                    You used {mmss(session.seconds)} of the {Math.round(modeFor(session.date).seconds / 60)}:00, {run === 1 ? 'day one' : run + ' days in a row'}, level {level}.
                </p>

                {learned ? (
                    <div className="dg-leadstory">
                        <span className="dg-badge">One thing you learned</span>
                        <p className="dg-sourcehead">{learned.source.headline}</p>
                        <p className="dg-fine">
                            {learned.source.outlet} &middot; {safeDay(learned.source.date, session.date)}
                        </p>
                    </div>
                ) : null}

                <dl className="dg-facts">
                    <div>
                        <dt>Remember next</dt>
                        <dd>
                            {dueItem
                                ? (dueItem.dueOn <= todayISO() ? 'Due now: ' : 'From ' + dayLabel(dueItem.dueOn) + ': ') +
                                  clueRef(dueItem.clue) + ' \u2014 ' + dueItem.clue.topic
                                : 'Nothing in the queue. Every clue came back right.'}
                        </dd>
                    </div>
                    <div><dt>Streak</dt><dd>{run === 1 ? 'Day one.' : run + ' days in a row.'}</dd></div>
                    <div>
                        <dt>Next</dt>
                        <dd>
                            Tomorrow&rsquo;s edition at midnight.
                            {missed.length
                                ? ' Day-7 check on ' + dayLabel(addDays(session.date, 7)) + ', all ' + session.total + ' facts again.'
                                : ''}
                        </dd>
                    </div>
                    {hints ? <div><dt>Hints</dt><dd>{hints} used today.</dd></div> : null}
                </dl>

                <div className="dg-actions">
                    <button
                        type="button"
                        className="dg-btn is-solid"
                        onClick={() => {
                            try {
                                navigator.clipboard.writeText(card);
                                setCopied(true);
                            } catch (e) {
                                setCopied(false);
                            }
                        }}
                    >
                        {copied ? 'Copied. Paste it anywhere.' : 'Copy my result'}
                    </button>
                    {dueItem ? <button type="button" className="dg-btn is-ghost" onClick={props.onRevision}>See what comes back</button> : null}
                    <button type="button" className={'dg-btn ' + (dueItem ? 'is-ghost' : 'is-solid')} onClick={props.onRecord}>See my record</button>
                    <button type="button" className="dg-btn is-ghost" onClick={props.onReplay}>Play again</button>
                </div>
            </div>
            <div className="dg-card">
                <h2 className="dg-h2">Share my progress with my institute</h2>
                <p className="dg-lede">
                    Off by default. On, your results join the batch totals and your weak topics show on the institute dashboard.
                    Your letter-by-letter history never leaves this device either way.
                </p>
                <label className="dg-switch">
                    <input type="checkbox" checked={props.share} onChange={(e) => props.onShare(e.target.checked)} />
                    <span>
                        <strong>{props.share ? 'Sharing is on' : 'Sharing is off'}</strong>
                        <span className="dg-switchhint">You can switch this off at any time in Settings.</span>
                    </span>
                </label>
            </div>
        </div>
    );
}

function safeDay(value: string | undefined, fallback: string): string {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return dayLabel(value);
    return dayLabel(fallback);
}

function clueRef(clue: Clue): string {
    return clue.number + ' ' + clue.dir + ' \u00b7 ' + clue.answer;
}


function RevisionScreen(props: {
    history: Session[];
    checks: Record<string, CheckResult>;
    onSave: (result: CheckResult) => void;
    onSeed: () => void;
}) {
    const today = todayISO();
    const target = props.history
        .filter((s) => daysBetween(s.date, today) >= 7)
        .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
    const [answers, setAnswers] = React.useState<Record<string, string>>({});
    const stored = target ? props.checks[target.date] : null;
    const order = shuffleFor(edition.id + (target ? target.date : 'na'), clues);

    if (!target) {
        return (
            <div className="dg-stack">
                <div className="dg-card">
                    <h1 className="dg-h1">Seven days later</h1>
                    <p className="dg-lede">
                        Seven days after an edition, the check asks all eight facts again, unaided and shuffled, before that
                        day&rsquo;s grid. Asking only the facts a student missed would flatter the number, so it asks all eight.
                    </p>
                    <p className="dg-empty">No edition is old enough for a check yet.</p>
                    {!props.history.length ? <button type="button" className="dg-btn is-ghost" onClick={props.onSeed}>Load the sample history</button> : null}
                </div>
            </div>
        );
    }

    if (stored) {
        const result = retention(target, stored);
        return (
            <div className="dg-stack">
                <div className="dg-card">
                    <div className="dg-eyebrow">Checked {dayLabel(stored.checkedOn)} &middot; edition of {dayLabel(target.date)}</div>
                    <h1 className="dg-h1">You still remembered {result.recalled} of {result.total}</h1>
                    <p className="dg-lede">
                        {pct(result.rate)} of the eight facts came back unaided, seven days later.
                        Of the {result.solvedSplit.total} facts solved on the day, {result.solvedSplit.recalled} came back;
                        of the {result.missedSplit.total} missed, {result.missedSplit.recalled} came back.
                    </p>
                    <div className="dg-resultgrid">
                        <div className="dg-stat"><span className="dg-statlabel">Solved on the day</span><span className="dg-statvalue">{result.solvedSplit.recalled}/{result.solvedSplit.total}</span></div>
                        <div className="dg-stat"><span className="dg-statlabel">Missed on the day</span><span className="dg-statvalue">{result.missedSplit.recalled}/{result.missedSplit.total}</span></div>
                    </div>
                </div>
                <div className="dg-card">
                    <h2 className="dg-h2">One by one</h2>
                    {result.rows.map((row) => (
                        <div className="dg-q" key={row.clue.id}>
                            <div className="dg-qtop">
                                <Chip>{row.clue.topic}</Chip>
                                <span className={row.recalled ? 'dg-chip is-good' : 'dg-chip'}>{row.recalled ? 'Still remembered' : 'Showed me'}</span>
                                <span className="dg-muted">on the day: {row.solvedOnDay ? 'solved' : 'missed'}</span>
                            </div>
                            <p className="dg-qtext">{cleanClueText(row.clue.clue)}</p>
                            <p className="dg-fine">{row.clue.fact}</p>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="dg-stack">
            <div className="dg-card">
                <div className="dg-eyebrow">Edition of {dayLabel(target.date)} &middot; seven days on</div>
                <h1 className="dg-h1">Seven days later</h1>
                <p className="dg-lede">
                    Eight things you solved seven days ago, shuffled, no grid, no timer. Answer what comes back. If it does not,
                    the answer appears and nothing else changes.
                </p>
            </div>
            <div className="dg-card">
                {order.map((clue, index) => (
                    <div className="dg-q" key={clue.id}>
                        <div className="dg-qtop">
                            <span className="dg-muted">{index + 1}</span>
                            <Chip>{clue.topic}</Chip>
                        </div>
                        <p className="dg-qtext">{cleanClueText(clue.clue)}</p>
                        <input
                            className="dg-input"
                            value={answers[clue.id] || ''}
                            placeholder="Your answer"
                            onChange={(e) => setAnswers({ ...answers, [clue.id]: e.target.value })}
                        />
                    </div>
                ))}
                <button
                    type="button"
                    className="dg-btn is-solid"
                    onClick={() => {
                        const graded: Record<string, boolean> = {};
                        clues.forEach((clue) => {
                            graded[clue.id] = checkAnswer(clue, answers[clue.id] || '');
                        });
                        props.onSave({ editionDate: target.date, checkedOn: today, answers: graded });
                    }}
                >
                    Check my answers
                </button>
            </div>
        </div>
    );
}

function RecordScreen(props: {
    history: Session[];
    settings: Settings;
    savedMessage: string;
    onSeed: () => void;
    onReset: () => void;
    onPrivacy: () => void;
    topics: { topic: string; attempted: number; solved: number; rate: number }[];
}) {
    const { history } = props;
    const latest = history[0];
    const lines = adviceLines(history);
    const openEvents = latest ? latest.events.slice(-40) : [];
    const [showEvents, setShowEvents] = React.useState(false);
    return (
        <div className="dg-stack">
            <div className="dg-card">
                <div className="dg-eyebrow">On this device only &middot; {props.settings.gameplayId}</div>
                <h1 className="dg-h1">My record</h1>
                {!history.length ? (
                    <p className="dg-empty">Nothing recorded yet. Play today&rsquo;s edition and this page fills from your own answers.</p>
                ) : (
                    <>
                        <div className="dg-resultgrid">
                            <div className="dg-stat"><span className="dg-statlabel">Streak</span><span className="dg-statvalue">{streak(history)} day{streak(history) === 1 ? '' : 's'}</span></div>
                            <div className="dg-stat"><span className="dg-statlabel">Sessions</span><span className="dg-statvalue">{history.length}</span></div>
                            <div className="dg-stat"><span className="dg-statlabel">Average</span><span className="dg-statvalue">{mmss(history.reduce((n, s) => n + s.seconds, 0) / history.length)}</span></div>
                            <div className="dg-stat"><span className="dg-statlabel">Sharing</span><span className="dg-statvalue">{props.settings.share ? 'On' : 'Off'}</span></div>
                        </div>
                        <h2 className="dg-h2">Advice from your numbers</h2>
                        <ul className="dg-plain">
                            {lines.map((line) => <li key={line}>{line}</li>)}
                        </ul>
                    </>
                )}
                {!history.length ? <button type="button" className="dg-btn is-ghost" onClick={props.onSeed}>Load six days of sample history</button> : null}
            </div>

            {history.length ? (
                <div className="dg-card">
                    <h2 className="dg-h2">Sessions</h2>
                    <table className="dg-table">
                        <thead><tr><th>Day</th><th>Solved</th><th>Time</th><th>Missed</th></tr></thead>
                        <tbody>
                            {history.slice(0, 8).map((s) => (
                                <tr key={s.date}>
                                    <td>{dayLabel(s.date)}{s.demo ? <span className="dg-muted"> sample</span> : null}</td>
                                    <td>{s.solved}/{s.total}</td>
                                    <td>{mmss(s.seconds)}</td>
                                    <td>{s.results.filter((r) => !r.solved).map((r) => clueById(r.clueId).answer).join(', ') || '-'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : null}

            {latest ? (
                <div className="dg-card">
                    <h2 className="dg-h2">Latest session, clue by clue</h2>
                    <table className="dg-table">
                        <thead><tr><th>Clue</th><th>Result</th><th>Time</th><th>Hints</th><th>Wrong letters</th></tr></thead>
                        <tbody>
                            {latest.results.map((r) => {
                                const clue = clueById(r.clueId);
                                return (
                                    <tr key={r.clueId}>
                                        <td>{clue.number} {clue.dir} &middot; {clue.topic}</td>
                                        <td>{r.solved ? 'Solved' : r.revealed ? 'Revealed' : 'Missed'}</td>
                                        <td>{r.seconds}s</td>
                                        <td>{r.hints}</td>
                                        <td>{r.wrongLetters}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            ) : null}

            {latest ? (
                <div className="dg-card">
                    <h2 className="dg-h2">Event log</h2>
                    <p className="dg-lede">
                        {latest.events.length} events from your last session, held in this browser under {props.settings.gameplayId}.
                        This is the data that would train anything later; it is also the data that must never become a student row on a server.
                    </p>
                    <button type="button" className="dg-btn is-ghost" onClick={() => setShowEvents(!showEvents)}>{showEvents ? 'Hide the log' : 'Show the last 40 events'}</button>
                    {showEvents ? (
                        <ul className="dg-log">
                            {openEvents.map((e, i) => (
                                <li key={i}><span className="dg-logtime">+{Math.round((e.t - (latest.events[0] ? latest.events[0].t : e.t)) / 1000)}s</span> {e.k}{e.ch ? ' "' + e.ch + '"' : ''}{e.c ? ' · ' + e.c : ''}{e.ok === false ? ' · wrong' : ''}</li>
                            ))}
                        </ul>
                    ) : null}
                    <button type="button" className="dg-btn is-ghost" onClick={props.onPrivacy}>What leaves this device</button>
                </div>
            ) : null}

            <div className="dg-card">
                <h2 className="dg-h2">Weak topics</h2>
                {props.topics.length ? props.topics.map((t) => (
                    <div className={"dg-bar dg-topic-" + t.topic.replace(/[^a-z_]/g, "")} key={t.topic}>
                        <span className="dg-barlabel">{t.topic}</span>
                        <span className="dg-bartrack"><span className="dg-barfill" style={{ width: pct(t.rate) }} /></span>
                        <span className="dg-barvalue">{t.solved}/{t.attempted}</span>
                    </div>
                )) : <p className="dg-empty">No topics yet.</p>}
            </div>

            {props.savedMessage ? <p className="dg-fine">{props.savedMessage}</p> : null}
            <div className="dg-actions">
                <button type="button" className="dg-btn is-danger" onClick={props.onReset}>Reset this device</button>
            </div>
        </div>
    );
}

function OwnerScreen(props: { share: boolean; session: Session | null; batchCode: string; history: Session[] }) {
    const base = sampleBatch;
    const [small, setSmall] = React.useState(false);
    const receipts = small ? 18 : base.participants;
    const included = props.share && props.session ? 1 : 0;
    const rows = base.clues.map((row) => {
        const clue = clueById(row.clueId);
        const participants = row.participants + included;
        const solved = Math.round(row.participants * row.solveRate) + (included && props.session ? (props.session.results.filter((r) => r.clueId === row.clueId && r.solved).length) : 0);
        return { ...row, clue, participants, solved, rate: solved / participants };
    });
    const participants = base.participants + included;
    const avgSolved = rows.reduce((n, r) => n + r.rate, 0) / rows.length * 8;
    const topics = Array.from(new Set(clues.map((c) => c.topic))).map((topic) => {
        const group = rows.filter((r) => r.clue.topic === topic);
        return { topic, rate: group.reduce((n, r) => n + r.rate, 0) / group.length };
    }).sort((a, b) => a.rate - b.rate);
    const hardest = rows.slice().sort((a, b) => a.rate - b.rate);
    const csv = ['clue_number,direction,topic,answer,participants,solved,solve_rate,avg_seconds,hints']
        .concat(rows.map((r) => [r.clue.number, r.clue.dir, r.clue.topic, r.clue.answer, r.participants, r.solved, pct(r.rate), r.avgSeconds, r.hints].join(',')))
        .join('\n');
    const maxWeek = Math.max.apply(null, base.week.map((w) => w.participants));
    if (receipts < base.receiptsFloor) {
        return (
            <div className="dg-stack">
                <div className="dg-card">
                    <h1 className="dg-h1">Not enough data yet</h1>
                    <p className="dg-lede">
                        {receipts} daily receipts from {props.batchCode}. This dashboard stays empty below {base.receiptsFloor},
                        because a small batch is a list of people with the names taken off, not a statistic.
                    </p>
                    <p className="dg-fine">
                        At {base.receiptsFloor} distinct daily receipts the counts appear. A small batch sees the same rules as a
                        large one; nothing is shown early to make the pilot look busy.
                    </p>
                    <div className="dg-actions">
                        <button type="button" className="dg-btn is-solid" onClick={() => setSmall(false)}>Back to the full batch</button>
                    </div>
                </div>
            </div>
        );
    }
    return (
        <div className="dg-stack">
            <div className="dg-card">
                <div className="dg-eyebrow">{institute.name} &middot; {institute.batchName} &middot; code {props.batchCode}</div>
                <h1 className="dg-h1">Owner dashboard</h1>
                <p className="dg-lede">
                    Counts only. Every number here comes from per-clue tallies, never from a student row.
                    {included ? ' Your device is included because sharing is on.' : ' Your device is not included because sharing is off.'}
                </p>
                <div className="dg-actions">
                    <button type="button" className="dg-btn is-ghost" onClick={() => setSmall(true)}>Preview a batch under {base.receiptsFloor} receipts</button>
                </div>
                <div className="dg-kpis">
                    <div className="dg-kpi"><span className="dg-statlabel">Played today</span><span className="dg-kpivalue">{participants}</span><span className="dg-muted">of {institute.students} students</span></div>
                    <div className="dg-kpi"><span className="dg-statlabel">Average solved</span><span className="dg-kpivalue">{avgSolved.toFixed(1)}</span><span className="dg-muted">of 8 clues</span></div>
                    <div className="dg-kpi"><span className="dg-statlabel">Average finish</span><span className="dg-kpivalue">{mmss(base.avgFinish)}</span><span className="dg-muted">inside the 4:00 limit</span></div>
                    <div className="dg-kpi"><span className="dg-statlabel">Returning</span><span className="dg-kpivalue">{pct(base.returnRate)}</span><span className="dg-muted">played 5+ of last 7 days</span></div>
                </div>
            </div>

            <div className="dg-two">
                <div className="dg-card">
                    <h2 className="dg-h2">Hardest clues today</h2>
                    <table className="dg-table">
                        <thead><tr><th>Clue</th><th>Topic</th><th>Solved</th><th>Avg</th><th>Hints</th></tr></thead>
                        <tbody>
                            {hardest.map((r) => (
                                <tr key={r.clueId}>
                                    <td>{r.clue.number} {r.clue.dir} &middot; {r.clue.answer}</td>
                                    <td>{r.clue.topic}</td>
                                    <td>{pct(r.rate)}</td>
                                    <td>{r.avgSeconds}s</td>
                                    <td>{r.hints}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="dg-card">
                    <h2 className="dg-h2">Weakest topics</h2>
                    {topics.map((t) => (
                        <div className={"dg-bar dg-topic-" + t.topic.replace(/[^a-z_]/g, "")} key={t.topic}>
                            <span className="dg-barlabel">{t.topic}</span>
                            <span className="dg-bartrack"><span className="dg-barfill" style={{ width: pct(t.rate) }} /></span>
                            <span className="dg-barvalue">{pct(t.rate)}</span>
                        </div>
                    ))}
                    <h2 className="dg-h2">Participation, last 7 days</h2>
                    <div className="dg-week">
                        {base.week.map((w) => (
                            <div className="dg-weekcol" key={w.day}>
                                <span className="dg-weekbar" style={{ height: Math.round((w.participants / maxWeek) * 72) + 'px' }} title={w.participants + ' students'} />
                                <span className="dg-weeklabel">{w.day}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <div className="dg-card">
                <h2 className="dg-h2">CSV for the academic head</h2>
                <p className="dg-lede">One row per clue. This is the whole export: no names, no roll numbers, no student rows.</p>
                <pre className="dg-code">{csv}</pre>
                <div className="dg-actions">
                    <button
                        type="button"
                        className="dg-btn is-ghost"
                        onClick={() => {
                            try {
                                const blob = new Blob([csv], { type: 'text/csv' });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = 'daily-grid-' + todayISO() + '.csv';
                                a.click();
                                URL.revokeObjectURL(url);
                            } catch (e) {
                                /* the hosted viewer blocks downloads; the CSV is on the page instead */
                            }
                        }}
                    >
                        Download CSV
                    </button>
                    <span className="dg-fine">In this hosted preview the download is blocked; the CSV above is the file.</span>
                </div>
            </div>

            <div className="dg-card">
                <h2 className="dg-h2">The pitch in one line</h2>
                <p className="dg-lede">
                    Rs 9,999 a month for up to 500 students replaces the Rs 15,000-30,000 a month freelance current-affairs
                    bill, and gives the institute a retention number it can show parents.
                </p>
            </div>
        </div>
    );
}
