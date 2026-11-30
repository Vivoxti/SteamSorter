// Steam collections whose order is driven by a property: keeping their numbering in step
// with their contents, and reordering them by drag and drop in the left game list.
import { getLoadState, store, trackRevision } from './state';
import { AppOverview, SteamCollection, collectionsLoaded, findSteamAutorun, getApp, getCollection } from './steam';
import { dlog } from './debug';

/** Number every game of the collection by the property and keep it that way. */
export function bindCollection(collection: SteamCollection, propId: string) {
	store.bindCollection(collection.id, propId, collection.allApps.map((a) => a.appid));
	store.setSortGameList(true);
}

/** Games of a bound collection in the order the property gives them. */
function collectionOrder(collection: SteamCollection): number[] {
	const prop = store.getCollectionProperty(collection.id);
	const apps = collection.allApps;
	return (prop ? store.orderBy(prop, apps) : apps).map((a) => a.appid);
}

// ---- sync -------------------------------------------------------------

/** Steam fills collections in several passes at startup; let it settle before trusting them. */
const SETTLE_MS = 5000;
let loadedSince = 0;
let syncTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleSync(delay = 250) {
	clearTimeout(syncTimer);
	syncTimer = setTimeout(syncAll, delay);
}

function syncAll() {
	const status = getLoadState().status;
	if (status === 'error') return;
	if (status === 'loading' || !collectionsLoaded()) {
		loadedSince = 0;
		scheduleSync(1000);
		return;
	}
	loadedSince ||= Date.now();
	const wait = loadedSince + SETTLE_MS - Date.now();
	if (wait > 0) {
		scheduleSync(wait);
		return;
	}
	for (const b of [...store.bindings]) {
		const collection = getCollection(b.collectionId);
		if (!collection) continue;
		try {
			// A game Steam has an overview for but that isn't in the collection was really removed;
			// one without an overview may just not be loaded yet.
			const changed = store.syncCollection(
				b.collectionId,
				collection.allApps.map((a) => a.appid),
				(appid) => !!getApp(appid),
			);
			if (changed) dlog(`synced collection «${collection.displayName}»`);
		} catch (e) {
			dlog(`syncing collection ${b.collectionId} failed`, e);
		}
	}
}

/** Watch bound collections: games added to one get the last place, removed ones free theirs. */
export function startCollectionSync() {
	// Collections arrive from cloud storage a while after the plugin loads, and the watcher only
	// subscribes to what it could read, so start it once they are there.
	const waiting = setInterval(() => {
		if (!collectionsLoaded()) return;
		clearInterval(waiting);
		watchCollections();
	}, 1000);
}

function watchCollections() {
	const autorun = findSteamAutorun();
	if (!autorun) {
		dlog('MobX autorun not found, checking collections every 3 s instead');
		setInterval(() => scheduleSync(0), 3000);
		return;
	}
	autorun(() => {
		try {
			// Read what syncAll reads, so Steam's MobX re-runs this when it changes.
			trackRevision();
			for (const b of store.bindings) void getCollection(b.collectionId)?.allApps.length;
		} catch (e) {
			dlog('collection watcher failed', e);
		}
		scheduleSync();
	});
}

// ---- left game list ---------------------------------------------------

/** Order of a collection's games in the left game list; untouched unless it is bound. Never throws. */
export function sortGameListApps(collection: { id: string } | undefined, apps: AppOverview[]): AppOverview[] {
	try {
		trackRevision();
		const prop = collection && store.sortGameList ? store.getCollectionProperty(collection.id) : undefined;
		return prop ? store.orderBy(prop, apps) : apps;
	} catch {
		return apps;
	}
}

/** Rows of this collection are sorted by its property, so dropping on them reorders. */
export function isReorderable(collectionId: string): boolean {
	return store.sortGameList && !!store.getCollectionProperty(collectionId);
}

/** Games of the drag in progress, as last offered to a drop target. */
let dragged: number[] = [];

export function canDropOn(collectionId: string, target: number, appids: number[]): boolean {
	dragged = appids;
	if (!isReorderable(collectionId) || appids.includes(target)) return false;
	const collection = getCollection(collectionId);
	if (!collection) return false;
	// Games from elsewhere get added to the collection, which some collections don't allow.
	return collection.bAllowsDragAndDrop || appids.every((a) => collection.apps.has(a));
}

/** Dragging down drops below the target, anything else above it. */
export function dropsAfter(collectionId: string, target: number): boolean {
	const collection = getCollection(collectionId);
	if (!collection || !dragged.length) return false;
	const order = collectionOrder(collection);
	const at = order.indexOf(target);
	return dragged.every((a) => {
		const i = order.indexOf(a);
		return i >= 0 && i < at;
	});
}

/** Move the dropped games next to `target`, adding the ones that weren't in the collection. */
export function dropOn(collectionId: string, target: number, appids: number[]) {
	const collection = getCollection(collectionId);
	if (!collection) return;
	dragged = appids;
	const after = dropsAfter(collectionId, target);
	const order = collectionOrder(collection);
	const pos = new Map(order.map((a, i) => [a, i]));
	const inside = appids.filter((a) => pos.has(a)).sort((a, b) => pos.get(a)! - pos.get(b)!);
	const outside = appids.filter((a) => !pos.has(a));
	store.moveInCollection(collectionId, order, [...inside, ...outside], target, after);
	if (outside.length) {
		const overviews = outside.map(getApp).filter((a): a is AppOverview => !!a);
		collection.AsDragDropCollection()?.AddApps(overviews);
	}
	dragged = [];
}
