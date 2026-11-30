import { findModuleByExport, findModuleExport } from 'millennium';

/** The subset of Steam's CAppOverview the plugin relies on. */
export interface AppOverview {
	appid: number;
	display_name: string;
	sort_as?: string;
	icon_hash?: string;
	visible_in_game_list?: boolean;
}

interface AppStore {
	GetAppOverviewByAppID(appid: number): AppOverview | null;
	CompareSortAs(a: AppOverview, b: AppOverview): number;
	readonly allApps: AppOverview[];
}

// Millennium's typings declare window.appStore without the members used here.
const appStore = () => (window as unknown as { appStore?: AppStore }).appStore;

export function getApp(appid: number): AppOverview | null {
	return appStore()?.GetAppOverviewByAppID(appid) ?? null;
}

export function appName(appid: number): string {
	return getApp(appid)?.display_name ?? `App ${appid}`;
}

/** Games shown in the library, already in Steam's alphabetical order. */
export function libraryApps(): AppOverview[] {
	return appStore()?.allApps ?? [];
}

export function compareSortAs(a: AppOverview, b: AppOverview): number {
	const store = appStore();
	if (store) return store.CompareSortAs(a, b);
	return (a.sort_as ?? a.display_name ?? '').localeCompare(b.sort_as ?? b.display_name ?? '');
}

/** The subset of Steam's collection objects (window.collectionStore) the plugin relies on. */
export interface SteamCollection {
	readonly id: string;
	readonly displayName: string;
	/** Observable set of appids, including apps Steam has no overview for. */
	readonly apps: Set<number>;
	/** Games with an overview, in Steam's alphabetical order. */
	readonly allApps: AppOverview[];
	readonly bIsDynamic: boolean;
	readonly bAllowsDragAndDrop: boolean;
	AsDragDropCollection(): { AddApps(apps: AppOverview[]): void } | null;
}

interface CollectionStore {
	GetCollection(id: string): SteamCollection | null | undefined;
	/** Favorites, Hidden and the user's collections; undefined until Steam loaded them. */
	readonly collectionsFromStorage?: Map<string, SteamCollection>;
}

const collectionStore = () => (window as unknown as { collectionStore?: CollectionStore }).collectionStore;

export function getCollection(id: string): SteamCollection | null {
	return collectionStore()?.GetCollection(id) ?? null;
}

/** False while Steam is still loading collections from cloud storage. */
export function collectionsLoaded(): boolean {
	return !!collectionStore()?.collectionsFromStorage && libraryApps().length > 0;
}

export const FAVORITES_ID = 'favorite';

/** Collections that can drive their order by a property: Favorites and the user's own. */
export function sortableCollections(): SteamCollection[] {
	const all = [...(collectionStore()?.collectionsFromStorage?.values() ?? [])].filter((c) => c.id !== 'hidden');
	return all.sort((a, b) => Number(b.id === FAVORITES_ID) - Number(a.id === FAVORITES_ID) || a.displayName.localeCompare(b.displayName));
}

export function isSortableCollection(id: string): boolean {
	return id !== 'hidden' && !!collectionStore()?.collectionsFromStorage?.has(id);
}

export function appIconUrl(app: AppOverview | null): string | undefined {
	if (!app?.icon_hash) return undefined;
	return `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${app.appid}/${app.icon_hash}.jpg`;
}

interface ObservableBox<T> {
	get(): T;
	set(v: T): void;
}

/**
 * A MobX box created with Steam's own MobX instance. Steam's grid sorts inside a MobX
 * observer, so reading this box from our comparator makes the grid re-sort whenever we
 * bump it. Steam runs MobX with enforceActions:"never", so a plain set() is fine.
 */
export function createSteamObservableBox<T>(initial: T): ObservableBox<T> | null {
	try {
		const observable = findModuleExport(isMobxObservable);
		return observable ? observable.box(initial, { deep: false }) : null;
	} catch (e) {
		console.error('[SteamSorter] MobX not found, library will not re-sort live', e);
		return null;
	}
}

function isMobxObservable(e: any): boolean {
	return typeof e === 'function' && typeof e.box === 'function' && typeof e.array === 'function' && typeof e.map === 'function';
}

type Autorun = (view: () => void) => () => void;

/**
 * Steam's MobX autorun: re-runs `view` whenever Steam observables it read change (collection
 * contents, for one). Export names are minified, so recognise it by its source.
 */
export function findSteamAutorun(): Autorun | null {
	try {
		const mobx = findModuleByExport(isMobxObservable);
		const autorun = Object.values(mobx ?? {}).find((e) => {
			if (typeof e !== 'function') return false;
			const src = Function.prototype.toString.call(e);
			return src.includes('"Autorun"') && src.includes('.track(');
		});
		return (autorun as Autorun | undefined) ?? null;
	} catch (e) {
		console.error('[SteamSorter] MobX autorun not found', e);
		return null;
	}
}
