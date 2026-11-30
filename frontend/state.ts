import { useEffect, useState } from 'react';
import { SorterStore } from './store';
import { createSteamObservableBox } from './steam';
import { dlog } from './debug';
import { onLanguageChange } from './i18n';

export const store = new SorterStore();

/** Steam-side reactivity: read in hooks called from Steam's MobX observers. */
const revisionBox = createSteamObservableBox(0);
let uiRevision = 0;

export function trackRevision() {
	revisionBox?.get();
}

// Labels Steam renders (sort menu, section headers) are text too.
onLanguageChange(() => revisionBox?.set(++uiRevision));

export type LoadState = { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string };

let loadState: LoadState = { status: 'loading' };
const loadListeners = new Set<() => void>();

export function getLoadState() {
	return loadState;
}

function setLoadState(s: LoadState) {
	loadState = s;
	loadListeners.forEach((fn) => fn());
}

/**
 * Copy of the data in the Steam UI's localStorage, written on every change. It stands in for
 * data.json when the last changes never reached the file (backend down, Steam quit before the
 * debounced save) or the file can't be read.
 */
const MIRROR_KEY = 'steam_sorter.data';
/** Set while the mirror holds changes data.json doesn't have yet. */
const UNSAVED_KEY = 'steam_sorter.unsaved';

function readMirror(): { data: unknown; unsaved: boolean } {
	try {
		const raw = localStorage.getItem(MIRROR_KEY);
		return { data: raw ? JSON.parse(raw) : null, unsaved: localStorage.getItem(UNSAVED_KEY) === '1' };
	} catch {
		return { data: null, unsaved: false };
	}
}

function writeMirror(json: string) {
	try {
		localStorage.setItem(MIRROR_KEY, json);
		localStorage.setItem(UNSAVED_KEY, '1');
	} catch {
		// Storage full or unavailable: data.json still gets the change.
	}
}

function markSaved() {
	try {
		localStorage.removeItem(UNSAVED_KEY);
	} catch {
		// See writeMirror.
	}
}

function savedAt(data: unknown): number {
	const t = (data as { savedAt?: unknown } | null)?.savedAt;
	return typeof t === 'number' ? t : 0;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let failedSaves = 0;

function scheduleSave(delay = 300) {
	// Never overwrite the file with an empty store before it was read, or after a read error.
	if (loadState.status !== 'ready') return;
	clearTimeout(saveTimer);
	saveTimer = setTimeout(() => void save(), delay);
}

async function save() {
	const revision = store.revision;
	try {
		if (!(await backend.save_data(store.serialize()))) throw new Error('backend could not write data.json');
		if (failedSaves) dlog(`data.json saved after ${failedSaves} failed attempts`);
		failedSaves = 0;
		// A change made while the backend was writing has its own save queued.
		if (store.revision === revision) markSaved();
	} catch (e) {
		// The backend may be restarting; the localStorage copy already has the change.
		if (failedSaves++ === 0) dlog('saving data.json failed, retrying', e);
		scheduleSave(Math.min(30_000, 1000 * failedSaves));
	}
}

store.subscribe(() => {
	revisionBox?.set(++uiRevision);
	if (loadState.status !== 'ready') return;
	writeMirror(store.serialize());
	scheduleSave();
});

const LOAD_RETRY_MS = 1000;
const LOAD_GIVE_UP_MS = 120_000;

/**
 * data.json through the backend, parsed; null on first run. Right after Steam starts the Lua
 * backend may not be up yet, so keep asking for a while.
 */
async function readDataFile(): Promise<unknown> {
	const started = Date.now();
	for (let attempt = 1; ; attempt++) {
		try {
			// Millennium decodes a returned string that is valid JSON, so this is usually an object already.
			const raw: unknown = await backend.load_data();
			if (attempt > 1) dlog(`data.json read on attempt ${attempt}`);
			if (typeof raw !== 'string') return raw ?? null;
			return raw ? JSON.parse(raw) : null;
		} catch (e) {
			if (e instanceof SyntaxError) throw e;
			if (Date.now() - started > LOAD_GIVE_UP_MS) throw e;
			if (attempt === 1) console.warn('[SteamSorter] backend not ready, retrying', e);
			await new Promise((r) => setTimeout(r, LOAD_RETRY_MS));
		}
	}
}

export async function loadStore() {
	const mirror = readMirror();
	let file: unknown = null;
	let fileOk = true;
	try {
		file = await readDataFile();
	} catch (e) {
		dlog('could not read data.json', e);
		fileOk = false;
		if (!mirror.data) {
			setLoadState({ status: 'error', message: String(e) });
			return;
		}
	}
	// Only prefer the copy when the file missed its changes, so restoring data.json.bak by hand still works.
	const useMirror = !!mirror.data && (!fileOk || (mirror.unsaved && savedAt(mirror.data) > savedAt(file)));
	if (useMirror) dlog(`using the localStorage copy from ${new Date(savedAt(mirror.data)).toISOString()}, data.json missed it`);
	store.load(useMirror ? mirror.data : file);
	dlog(`loaded ${store.properties.length} properties, ${store.bindings.length} sorted collections`);
	setLoadState({ status: 'ready' });
	if (useMirror) scheduleSave(0);
	else markSaved();
}

/** Re-render a React component whenever the store or the language changes. */
export function useStore() {
	const [, setRev] = useState(0);
	const [, setLoad] = useState(loadState);
	useEffect(() => store.subscribe(() => setRev((r) => r + 1)), []);
	useEffect(() => onLanguageChange(() => setRev((r) => r + 1)), []);
	useEffect(() => {
		const fn = () => setLoad(loadState);
		loadListeners.add(fn);
		return () => void loadListeners.delete(fn);
	}, []);
	return store;
}
