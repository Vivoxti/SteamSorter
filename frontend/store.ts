// Pure data model for custom sort properties. No Steam / Millennium imports here,
// so the logic can be reasoned about (and tested) on its own.

export interface SortProperty {
	id: string;
	name: string;
	/** Value used as eSortBy in Steam's "Sort by" dropdown. Always >= SORT_ID_BASE. */
	sortId: number;
	/** true: bigger numbers first (ratings). false: smaller numbers first (rankings / places). */
	descending: boolean;
	/** Show a grid section header per distinct value instead of one block. */
	groupByValue: boolean;
}

/** A Steam collection whose order is driven by one property. */
export interface CollectionBinding {
	collectionId: string;
	propId: string;
	/** Games seen in the collection at the last sync, to tell newly added games from removed ones. */
	members: number[];
}

export interface SorterData {
	version: 1;
	/** Date.now() of the last serialize(); picks the newer of data.json and its localStorage copy. */
	savedAt: number;
	nextSortId: number;
	properties: SortProperty[];
	/** propertyId -> appid -> value */
	values: Record<string, Record<string, number>>;
	/** At most one binding per collection and per property. */
	bindings: CollectionBinding[];
	/** Left game list: order the games of bound collections by their property. */
	sortGameList: boolean;
	/** Which of the plugin's entry points Steam shows. */
	ui: UiOptions;
}

export interface UiOptions {
	/** Sort toggle above the left game list. */
	listButton: boolean;
	/** "Sorting" in a game's right-click menu. */
	appMenu: boolean;
	/** "Sorting" in a collection's right-click menu. */
	collectionMenu: boolean;
	/** Button on the game page. */
	pageButton: boolean;
}

const defaultUi = (): UiOptions => ({ listButton: true, appMenu: true, collectionMenu: true, pageButton: true });

/** Steam's own sort types are 1..11; stay far away from them. */
export const SORT_ID_BASE = 10000;

export type ConflictMode = 'keep' | 'shift';

export interface Conflict {
	value: number;
	appids: number[];
}

export function emptyData(): SorterData {
	return { version: 1, savedAt: 0, nextSortId: SORT_ID_BASE, properties: [], values: {}, bindings: [], sortGameList: true, ui: defaultUi() };
}

export function isValidValue(v: unknown): v is number {
	return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

/** Parse user input; returns null for an empty field, undefined for garbage. */
export function parseValue(text: string): number | null | undefined {
	const t = text.trim();
	if (t === '') return null;
	if (!/^\d+$/.test(t)) return undefined;
	const n = Number(t);
	return Number.isSafeInteger(n) ? n : undefined;
}

export class SorterStore {
	private data: SorterData = emptyData();
	private listeners = new Set<() => void>();

	/** Bumped on every change; observers (MobX box, React state) key off it. */
	revision = 0;

	load(raw: unknown) {
		this.data = sanitize(raw);
		this.emit();
	}

	serialize(): string {
		this.data.savedAt = Date.now();
		return JSON.stringify(this.data, null, '\t');
	}

	subscribe(fn: () => void): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	private emit() {
		this.revision++;
		for (const fn of this.listeners) fn();
	}

	// ---- properties -------------------------------------------------------

	get properties(): readonly SortProperty[] {
		return this.data.properties;
	}

	getProperty(id: string): SortProperty | undefined {
		return this.data.properties.find((p) => p.id === id);
	}

	getPropertyBySortId(sortId: number): SortProperty | undefined {
		return this.data.properties.find((p) => p.sortId === sortId);
	}

	createProperty(name: string, descending = false): SortProperty {
		const sortId = Math.max(this.data.nextSortId, SORT_ID_BASE);
		const prop: SortProperty = {
			id: `p${sortId}`,
			// The UI never passes an empty name; this only keeps the data valid.
			name: name.trim() || `#${this.data.properties.length + 1}`,
			sortId,
			descending,
			groupByValue: false,
		};
		this.data.nextSortId = sortId + 1;
		this.data.properties.push(prop);
		this.data.values[prop.id] = {};
		this.emit();
		return prop;
	}

	updateProperty(id: string, patch: Partial<Pick<SortProperty, 'name' | 'descending' | 'groupByValue'>>) {
		const prop = this.getProperty(id);
		if (!prop) return;
		if (patch.name !== undefined) prop.name = patch.name.trim() || prop.name;
		if (patch.descending !== undefined) prop.descending = patch.descending;
		if (patch.groupByValue !== undefined) prop.groupByValue = patch.groupByValue;
		this.emit();
	}

	deleteProperty(id: string) {
		this.data.properties = this.data.properties.filter((p) => p.id !== id);
		this.data.bindings = this.data.bindings.filter((b) => b.propId !== id);
		delete this.data.values[id];
		this.emit();
	}

	moveProperty(id: string, delta: -1 | 1) {
		const list = this.data.properties;
		const i = list.findIndex((p) => p.id === id);
		const j = i + delta;
		if (i < 0 || j < 0 || j >= list.length) return;
		[list[i], list[j]] = [list[j], list[i]];
		this.emit();
	}

	// ---- values -----------------------------------------------------------

	getValue(propId: string, appid: number): number | undefined {
		return this.data.values[propId]?.[appid];
	}

	/** All (appid, value) pairs of a property, ordered the way the sort would show them. */
	getEntries(propId: string): { appid: number; value: number }[] {
		const prop = this.getProperty(propId);
		const map = this.data.values[propId] ?? {};
		const out = Object.entries(map).map(([appid, value]) => ({ appid: Number(appid), value }));
		out.sort((a, b) => (prop?.descending ? b.value - a.value : a.value - b.value) || a.appid - b.appid);
		return out;
	}

	/** Other games (not in `appids`) that already hold `value`. */
	findConflict(propId: string, appids: number[], value: number): Conflict | null {
		const map = this.data.values[propId] ?? {};
		const self = new Set(appids.map(String));
		const clashing = Object.keys(map)
			.filter((k) => !self.has(k) && map[k] === value)
			.map(Number);
		return clashing.length ? { value, appids: clashing } : null;
	}

	/**
	 * Assign `value` to every game in `appids`.
	 * mode 'shift': every other game whose value is >= `value` gets +1 first, so the
	 * new value becomes unique and the rest of the ladder moves down by one step.
	 */
	setValue(propId: string, appids: number[], value: number, mode: ConflictMode = 'keep') {
		if (!isValidValue(value)) throw new Error(`Invalid value: ${value}`);
		const map = (this.data.values[propId] ??= {});
		const self = new Set(appids.map(String));
		if (mode === 'shift') {
			for (const k of Object.keys(map)) {
				if (!self.has(k) && map[k] >= value) map[k] += 1;
			}
		}
		for (const id of appids) map[id] = value;
		this.emit();
	}

	/** Exchange the values of two games in one step. */
	swapValues(propId: string, a: number, b: number) {
		const map = this.data.values[propId];
		if (!map || map[a] === undefined || map[b] === undefined) return;
		[map[a], map[b]] = [map[b], map[a]];
		this.emit();
	}

	clearValue(propId: string, appids: number[]) {
		const map = this.data.values[propId];
		if (!map) return;
		for (const id of appids) delete map[id];
		this.emit();
	}

	/** Renumber to remove gaps, keeping order and ties. Lowest value stays where it was. */
	compact(propId: string) {
		const map = this.data.values[propId];
		if (!map) return;
		const distinct = [...new Set(Object.values(map))].sort((a, b) => a - b);
		if (!distinct.length) return;
		const base = distinct[0];
		const remap = new Map(distinct.map((v, i) => [v, base + i]));
		for (const k of Object.keys(map)) map[k] = remap.get(map[k])!;
		this.emit();
	}

	// ---- collections ------------------------------------------------------

	get bindings(): readonly CollectionBinding[] {
		return this.data.bindings;
	}

	get sortGameList(): boolean {
		return this.data.sortGameList;
	}

	setSortGameList(on: boolean) {
		if (this.data.sortGameList === on) return;
		this.data.sortGameList = on;
		this.emit();
	}

	get ui(): Readonly<UiOptions> {
		return this.data.ui;
	}

	setUi(key: keyof UiOptions, on: boolean) {
		if (this.data.ui[key] === on) return;
		this.data.ui[key] = on;
		this.emit();
	}

	getBinding(collectionId: string): CollectionBinding | undefined {
		return this.data.bindings.find((b) => b.collectionId === collectionId);
	}

	getBindingForProperty(propId: string): CollectionBinding | undefined {
		return this.data.bindings.find((b) => b.propId === propId);
	}

	/** The property that drives a collection's order, if any. */
	getCollectionProperty(collectionId: string): SortProperty | undefined {
		const b = this.getBinding(collectionId);
		return b && this.getProperty(b.propId);
	}

	/** `apps` in the order the property shows them. Stable: ties keep the incoming order. */
	orderBy<T extends { appid: number }>(prop: SortProperty, apps: readonly T[]): T[] {
		return apps.slice().sort((a, b) => this.compare(prop, a, b));
	}

	/**
	 * Let a property drive a collection's order. `apps` are the collection's games in
	 * alphabetical order: games that already have a value keep their relative order and come
	 * first, the rest follow alphabetically, then everything is numbered 1..N. Replaces any
	 * earlier binding of the collection or of the property.
	 */
	bindCollection(collectionId: string, propId: string, apps: number[]) {
		const prop = this.getProperty(propId);
		if (!prop) return;
		this.data.bindings = this.data.bindings.filter((b) => b.collectionId !== collectionId && b.propId !== propId);
		const ordered = this.orderIds(prop, apps);
		this.renumber(prop, ordered);
		this.data.bindings.push({ collectionId, propId, members: ordered });
		this.emit();
	}

	/** Stop driving the collection's order. The values stay. */
	unbindCollection(collectionId: string) {
		const before = this.data.bindings.length;
		this.data.bindings = this.data.bindings.filter((b) => b.collectionId !== collectionId);
		if (this.data.bindings.length !== before) this.emit();
	}

	/**
	 * Bring a bound collection's numbering in line with its games (`apps`, alphabetical).
	 * Games new to the collection, and members that lost their value, go to the end; games
	 * that left it lose their value and the rest close the gap. `isGone` decides whether a
	 * member missing from `apps` really left (rather than not being loaded yet); members
	 * that are not gone keep their place. Returns true when anything changed.
	 */
	syncCollection(collectionId: string, apps: number[], isGone: (appid: number) => boolean = () => true): boolean {
		const b = this.getBinding(collectionId);
		const prop = b && this.getProperty(b.propId);
		if (!b || !prop) return false;
		const map = (this.data.values[prop.id] ??= {});
		const current = new Set(apps);
		const known = new Set(b.members);
		const missing = b.members.filter((a) => !current.has(a));
		const removed = new Set(missing.filter(isGone));
		const added = apps.filter((a) => !known.has(a) || map[a] === undefined);
		if (!removed.size && !added.length) return false;
		for (const a of removed) delete map[a];
		const addedSet = new Set(added);
		// Members that just aren't loaded yet are numbered in their place, so they come back to it.
		const kept = [...apps.filter((a) => !addedSet.has(a)), ...missing.filter((a) => !removed.has(a))];
		b.members = [...this.orderIds(prop, kept), ...added];
		this.renumber(prop, b.members);
		this.emit();
		return true;
	}

	/**
	 * Drag and drop in a bound collection: put `moved` (in the given order) right before
	 * `target`, or right after it, then renumber the whole collection. `ordered` is the
	 * collection's current order; moved games missing from it (dropped in from another
	 * collection) become members.
	 */
	moveInCollection(collectionId: string, ordered: number[], moved: number[], target: number, after: boolean) {
		const b = this.getBinding(collectionId);
		const prop = b && this.getProperty(b.propId);
		if (!b || !prop || !moved.length) return;
		const movedSet = new Set(moved);
		const rest = ordered.filter((a) => !movedSet.has(a));
		let at = rest.indexOf(target);
		if (at < 0) at = rest.length;
		else if (after) at++;
		const next = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
		this.renumber(prop, next);
		b.members = [...new Set([...b.members, ...next])];
		this.emit();
	}

	private orderIds(prop: SortProperty, appids: number[]): number[] {
		return this.orderBy(prop, appids.map((appid) => ({ appid }))).map((a) => a.appid);
	}

	/** Number games by position: 1..N, or N..1 for a "bigger first" property. */
	private renumber(prop: SortProperty, ordered: number[]) {
		const map = (this.data.values[prop.id] ??= {});
		ordered.forEach((appid, i) => (map[appid] = prop.descending ? ordered.length - i : i + 1));
	}

	// ---- sorting ----------------------------------------------------------

	/**
	 * Comparator over Steam app overviews. Games with a value come first (ordered by the
	 * property's direction), games without one go last. Returns 0 on ties so the caller
	 * can fall back to Steam's alphabetical order.
	 */
	compare(prop: SortProperty, a: { appid: number }, b: { appid: number }): number {
		const map = this.data.values[prop.id] ?? {};
		const va = map[a.appid];
		const vb = map[b.appid];
		if (va === undefined && vb === undefined) return 0;
		if (va === undefined) return 1;
		if (vb === undefined) return -1;
		return prop.descending ? vb - va : va - vb;
	}
}

function sanitize(raw: unknown): SorterData {
	const d = emptyData();
	if (!raw || typeof raw !== 'object') return d;
	const r = raw as Partial<SorterData>;
	const seenSortIds = new Set<number>();
	for (const p of Array.isArray(r.properties) ? r.properties : []) {
		if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue;
		if (!Number.isInteger(p.sortId) || p.sortId < SORT_ID_BASE || seenSortIds.has(p.sortId)) continue;
		seenSortIds.add(p.sortId);
		d.properties.push({
			id: p.id,
			name: p.name,
			sortId: p.sortId,
			descending: !!p.descending,
			groupByValue: !!p.groupByValue,
		});
		const vals: Record<string, number> = {};
		const src = r.values?.[p.id] ?? {};
		for (const [k, v] of Object.entries(src)) if (/^\d+$/.test(k) && isValidValue(v)) vals[k] = v;
		d.values[p.id] = vals;
	}
	const maxId = Math.max(SORT_ID_BASE - 1, ...seenSortIds);
	d.nextSortId = Math.max(Number.isInteger(r.nextSortId) ? r.nextSortId! : 0, maxId + 1);
	for (const b of Array.isArray(r.bindings) ? r.bindings : []) {
		if (!b || typeof b.collectionId !== 'string' || !b.collectionId || typeof b.propId !== 'string') continue;
		if (!d.values[b.propId] || d.bindings.some((x) => x.collectionId === b.collectionId || x.propId === b.propId)) continue;
		const members = Array.isArray(b.members) ? b.members.filter((n) => Number.isSafeInteger(n) && n > 0) : [];
		d.bindings.push({ collectionId: b.collectionId, propId: b.propId, members: [...new Set(members)] });
	}
	if (typeof r.sortGameList === 'boolean') d.sortGameList = r.sortGameList;
	for (const key of Object.keys(d.ui) as (keyof UiOptions)[]) {
		const v = (r.ui as Partial<UiOptions> | undefined)?.[key];
		if (typeof v === 'boolean') d.ui[key] = v;
	}
	if (typeof r.savedAt === 'number' && Number.isFinite(r.savedAt)) d.savedAt = r.savedAt;
	return d;
}
