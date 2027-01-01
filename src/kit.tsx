// Local-storage variant of the storage hook, used when the app runs as a plain
// web app. The hosted demo swaps this one file for the Instinct files kit.
import { useEffect, useState } from 'react';

export type Saved = { ready: boolean; message: string };

export function useStored<T>(key: string, initial: T): readonly [T, (value: T) => void, Saved] {
    const [value, setValue] = useState<T>(initial);
    const [saved, setSaved] = useState<Saved>({ ready: false, message: '' });

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(key);
            if (raw) setValue(JSON.parse(raw) as T);
            setSaved({ ready: true, message: '' });
        } catch (e) {
            setSaved({ ready: true, message: 'This browser blocked local storage, so nothing here will be saved.' });
        }
    }, [key]);

    const write = (next: T) => {
        setValue(next);
        try {
            window.localStorage.setItem(key, JSON.stringify(next));
        } catch (e) {
            setSaved({ ready: true, message: 'This browser blocked local storage, so nothing here will be saved.' });
        }
    };

    return [value, write, saved] as const;
}
