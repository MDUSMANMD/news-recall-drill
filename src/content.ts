// Demo edition content. Every clue is bound to a source line, which is what the
// faculty screen approves before anything reaches a batch.
//
// IMPORTANT: this edition is a walkthrough. The source lines below are marked
// "Sample feed" on purpose - they are written for the demo, not quoted from a
// real outlet. In a live edition each clue carries the headline and URL of the
// story the institute's feed actually published.

export type Clue = {
    id: string;
    number: number;
    dir: 'across' | 'down';
    row: number;
    col: number;
    answer: string;
    clue: string;
    topic: string;
    fact: string;
    question: string;
    accept: string[];
    source: { outlet: string; headline: string; date: string; url?: string };
};

export type Institute = {
    name: string;
    monogram: string;
    batchName: string;
    batchCode: string;
    students: number;
};

export const institute: Institute = {
    name: 'Sankalp IAS',
    monogram: 'SI',
    batchName: 'UPSC Prelims 2027 - Batch A',
    batchCode: 'SANKALP-A',
    students: 412,
};

export const edition = {
    id: 'edition-',
    label: 'Edition',
    date: '',
    seconds: 240,
    demo: true,
    approvalHash: '',
};

const FIXTURE: Clue[] = [
    {
        id: 'c1', number: 1, dir: 'across', row: 0, col: 2, answer: 'BUDGET',
        clue: 'The annual statement of receipts and spending, read in Parliament on 1 February',
        topic: 'Economy',
        fact: 'The Union Budget is presented on 1 February, a date moved from the last working day of February in 2017.',
        question: 'On which date is the Union Budget presented?',
        accept: ['1 february', '1 feb', 'february 1', 'feb 1', '1st february'],
        source: { outlet: 'Sample feed', headline: 'Budget session to begin on 31 January; finance bill follows the speech', date: '1 Jan 2027' },
    },
    {
        id: 'c2', number: 2, dir: 'down', row: 0, col: 7, answer: 'TREATY',
        clue: 'A formally signed agreement between two states',
        topic: 'International relations',
        fact: 'A treaty is a written agreement between states; it binds only after signature and, in India, ratification.',
        question: 'What is a formally signed agreement between two states called?',
        accept: ['treaty', 'a treaty'],
        source: { outlet: 'Sample feed', headline: 'Two neighbours sign river-sharing treaty after nine rounds of talks', date: '1 Jan 2027' },
    },
    {
        id: 'c3', number: 3, dir: 'across', row: 1, col: 7, answer: 'RBI',
        clue: 'The institution that sets the repo rate (abbr.)',
        topic: 'Economy',
        fact: 'The Reserve Bank of India sets the repo rate at its Monetary Policy Committee meetings, held at least four times a year.',
        question: 'Which institution sets the repo rate in India?',
        accept: ['rbi', 'reserve bank of india', 'the reserve bank of india'],
        source: { outlet: 'Sample feed', headline: 'Policy panel holds repo rate, flags food prices', date: '1 Jan 2027' },
    },
    {
        id: 'c4', number: 4, dir: 'across', row: 2, col: 1, answer: 'VACCINE',
        clue: 'A cold chain exists to keep this dose stable',
        topic: 'Science and health',
        fact: 'A vaccine cold chain keeps doses between 2 and 8 degrees Celsius from factory to arm.',
        question: 'What does a cold chain keep stable until it is given?',
        accept: ['vaccine', 'a vaccine', 'vaccines'],
        source: { outlet: 'Sample feed', headline: 'Cold-chain drive reaches 41 districts before the second dose round', date: '1 Jan 2027' },
    },
    {
        id: 'c5', number: 5, dir: 'across', row: 4, col: 2, answer: 'SUMMIT',
        clue: 'A meeting of heads of government, such as the G20 holds',
        topic: 'International relations',
        fact: 'A summit is a meeting of heads of state or government; India hosted the G20 summit in 2023.',
        question: 'What is a meeting of heads of government called?',
        accept: ['summit', 'a summit'],
        source: { outlet: 'Sample feed', headline: 'Leaders arrive for the two-day summit; trade on the agenda', date: '1 Jan 2027' },
    },
    {
        id: 'c6', number: 5, dir: 'down', row: 4, col: 2, answer: 'SENSEX',
        clue: 'The BSE benchmark built from thirty stocks',
        topic: 'Markets',
        fact: 'The Sensex tracks 30 stocks on the Bombay Stock Exchange; the Nifty tracks 50 on the NSE.',
        question: 'Which benchmark index tracks 30 stocks on the BSE?',
        accept: ['sensex', 'the sensex', 'bse sensex'],
        source: { outlet: 'Sample feed', headline: 'Benchmark ends the year 9 per cent higher; banks lead the last session', date: '1 Jan 2027' },
    },
    {
        id: 'c7', number: 6, dir: 'across', row: 6, col: 0, answer: 'MONSOON',
        clue: 'The season the IMD declares over Kerala around 1 June',
        topic: 'Geography',
        fact: 'The southwest monsoon is declared over Kerala around 1 June; it waters about three quarters of India\u2019s rainfall.',
        question: 'Which season does the IMD declare over Kerala around 1 June?',
        accept: ['monsoon', 'the monsoon', 'southwest monsoon', 'sw monsoon'],
        source: { outlet: 'Sample feed', headline: 'Monsoon onset declared over Kerala, two days ahead of normal', date: '1 Jan 2027' },
    },
    {
        id: 'c8', number: 7, dir: 'across', row: 8, col: 2, answer: 'ELECTION',
        clue: 'The process the Model Code of Conduct governs',
        topic: 'Polity',
        fact: 'The Model Code of Conduct applies from the day the Election Commission announces a poll until results are declared.',
        question: 'Which process does the Model Code of Conduct govern?',
        accept: ['election', 'elections', 'an election'],
        source: { outlet: 'Sample feed', headline: 'Poll body issues code of conduct for the five-state round', date: '1 Jan 2027' },
    },
];

export const clues: Clue[] = FIXTURE.slice();

export let gridRows = 10;
export let gridCols = 10;
export let editionState: 'today' | 'fallback' | 'awaiting' | 'none' = 'none';

// Sample batch: anonymous counts only, as the institute's dashboard would hold
// them. Nothing here identifies a student - there is one row per clue.
export type BatchClue = { clueId: string; participants: number; solveRate: number; avgSeconds: number; hints: number };

export const sampleBatch = {
    label: 'Sample batch data',
    participants: 268,
    receiptsFloor: 30,
    returnRate: 0.61,
    avgFinish: 221,
    week: [
        { day: 'Sat 26', participants: 214 },
        { day: 'Sun 27', participants: 231 },
        { day: 'Mon 28', participants: 198 },
        { day: 'Tue 29', participants: 245 },
        { day: 'Wed 30', participants: 262 },
        { day: 'Thu 31', participants: 251 },
        { day: 'Fri 1', participants: 268 },
    ],
    clues: [
        { clueId: 'c1', participants: 268, solveRate: 0.86, avgSeconds: 22, hints: 21 },
        { clueId: 'c2', participants: 268, solveRate: 0.52, avgSeconds: 38, hints: 74 },
        { clueId: 'c3', participants: 268, solveRate: 0.94, avgSeconds: 12, hints: 9 },
        { clueId: 'c4', participants: 268, solveRate: 0.71, avgSeconds: 27, hints: 38 },
        { clueId: 'c5', participants: 268, solveRate: 0.63, avgSeconds: 31, hints: 51 },
        { clueId: 'c6', participants: 268, solveRate: 0.48, avgSeconds: 41, hints: 82 },
        { clueId: 'c7', participants: 268, solveRate: 0.83, avgSeconds: 24, hints: 24 },
        { clueId: 'c8', participants: 268, solveRate: 0.66, avgSeconds: 29, hints: 44 },
    ] as BatchClue[],
};

// Six days of history for the walkthrough, so the revision queue and the streak
// have something real to show. Loaded only when the demo button is pressed.
export const sampleHistory = [
    { daysAgo: 8, solved: 5, seconds: 212, misses: ['c6', 'c2'] },
    { daysAgo: 7, solved: 6, seconds: 196, misses: ['c6', 'c8'] },
    { daysAgo: 6, solved: 5, seconds: 208, misses: ['c2', 'c6', 'c8'] },
    { daysAgo: 5, solved: 6, seconds: 199, misses: ['c6', 'c2'] },
    { daysAgo: 4, solved: 4, seconds: 236, misses: ['c6', 'c5', 'c2', 'c4'] },
    { daysAgo: 3, solved: 7, seconds: 174, misses: ['c6'] },
    { daysAgo: 2, solved: 6, seconds: 188, misses: ['c2', 'c5'] },
    { daysAgo: 1, solved: 5, seconds: 214, misses: ['c6', 'c8', 'c2'] },
];

// Swap the built-in fixture for a generated edition. Called once before the app
// renders, so every screen reads the same arrays it always did.
export function applyEdition(next: {
    date: string;
    label?: string;
    size: number;
    clues: Clue[];
    state: 'today' | 'fallback' | 'awaiting' | 'none';
    approvalHash?: string;
}) {
    clues.length = 0;
    next.clues.forEach((clue) => clues.push(clue));
    gridRows = next.size;
    gridCols = next.size;
    editionState = next.state;
    edition.id = 'edition-' + next.date;
    edition.date = next.date;
    edition.label = next.label || 'Edition';
    edition.demo = false;
    edition.approvalHash = next.approvalHash || '';
}
