import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyEdition } from './content';
import { loadEdition } from './editions';
import './style.css';

function label(date: string) {
    return new Date(date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

async function start() {
    try {
        const result = await loadEdition();
        if (result.edition) {
            applyEdition({
                date: result.edition.date,
                label: 'Edition of ' + label(result.edition.date),
                size: result.edition.size,
                clues: result.edition.clues,
                state: result.state,
                approvalHash: result.edition.approval ? result.edition.approval.hash : '',
            });
        }
    } catch (e) {
        // no editions in the repo yet: the built-in fixture stays
    }
    createRoot(document.getElementById('root')!).render(<App />);
}

void start();
