// Editions come from the repo: public/editions/<date>.json, written by
// tools/generate_edition.py and approved by tools/approve_edition.py.
export type LoadedClue = {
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
    source: { outlet: string; headline: string; url?: string; date: string };
};

export type LoadedEdition = {
    date: string;
    generatedAt: string;
    generator: string;
    size: number;
    grid: string[];
    clues: LoadedClue[];
    status: 'pending' | 'approved' | 'rejected';
    approval?: { by: string; hash: string; at: string };
    review: { clueRule: boolean; failed: { answer: string; why: string }[]; checker: string[] };
};

export type EditionState = 'today' | 'fallback' | 'awaiting' | 'none';

const base = (import.meta as any).env && (import.meta as any).env.BASE_URL ? (import.meta as any).env.BASE_URL : '/';

async function getJson(path: string) {
    const response = await fetch(base + path, { cache: 'no-store' });
    if (!response.ok) throw new Error(path + ' ' + response.status);
    return response.json();
}

export async function loadEdition(): Promise<{ edition: LoadedEdition | null; state: EditionState; today: string; available: string[] }> {
    const today = new Date().toISOString().slice(0, 10);
    let dates: string[] = [];
    try {
        const index = await getJson('editions/index.json');
        dates = index.dates || [];
    } catch (e) {
        return { edition: null, state: 'none', today, available: [] };
    }
    const load = async (date: string) => {
        try {
            return (await getJson('editions/' + date + '.json')) as LoadedEdition;
        } catch (e) {
            return null;
        }
    };
    if (dates.indexOf(today) >= 0) {
        const todays = await load(today);
        if (todays && todays.status === 'approved') return { edition: todays, state: 'today', today, available: dates };
        const previous = dates.filter((d) => d !== today);
        for (const date of previous) {
            const candidate = await load(date);
            if (candidate && candidate.status === 'approved') {
                return { edition: candidate, state: todays ? 'awaiting' : 'fallback', today, available: dates };
            }
        }
        return { edition: null, state: 'awaiting', today, available: dates };
    }
    for (const date of dates) {
        const candidate = await load(date);
        if (candidate && candidate.status === 'approved') return { edition: candidate, state: 'fallback', today, available: dates };
    }
    return { edition: null, state: 'none', today, available: dates };
}
