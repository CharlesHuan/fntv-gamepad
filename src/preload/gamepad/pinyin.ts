import dictionary from './pinyin.json';

const syllables: Readonly<Record<string, string>> = dictionary;
const names = Object.keys(syllables).filter((key) => /^[a-z]+$/.test(key));

export interface PinyinCandidates {
    syllable: string;
    remaining: string;
    characters: string[];
}

/** Offline character composition. Multiple syllables can be committed one at a time. */
export function getPinyinCandidates(composition: string): PinyinCandidates {
    const normalized = composition.toLowerCase().replace(/ü/g, 'v').replace(/[^a-z']/g, '');
    const explicit = normalized.indexOf("'");
    const head = explicit >= 0 ? normalized.slice(0, explicit) : normalized;
    let selected = head;
    if (!syllables[selected]) {
        const completePrefix = names.filter((name) => head.startsWith(name)).sort((a, b) => b.length - a.length)[0];
        selected = completePrefix ?? names.find((name) => name.startsWith(head)) ?? '';
    }
    if (!selected || !normalized) return { syllable: '', remaining: '', characters: [] };

    const remaining = head.startsWith(selected)
        ? normalized.slice(selected.length).replace(/^'/, '')
        : '';
    return { syllable: selected, remaining, characters: Array.from(syllables[selected] ?? '') };
}
