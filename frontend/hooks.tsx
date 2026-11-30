// Everything here is called from Steam's own code through the rewrites in
// backend/patches.json (as window.__ssrt.<name>, set in index.tsx). Keep the
// names in sync with that file, and never throw: an exception here breaks the library.
import { ComponentType, MouseEvent, ReactElement, ReactNode, useState } from 'react';
import { MenuItem } from 'millennium';
import { SORT_ID_BASE } from './store';
import { store, trackRevision, useStore } from './state';
import { AppOverview, compareSortAs, isSortableCollection } from './steam';
import { valueSummary } from './ui/actions';
import { t } from './i18n';
import { dlog } from './debug';
import { openValuesModal } from './ui/ValuesModal';
import { openCollectionSortModal } from './ui/CollectionSortModal';
import { canDropOn, dropOn, dropsAfter, isReorderable } from './collections';

export { sortGameListApps } from './collections';

type Comparator = (a: AppOverview, b: AppOverview) => number;

/** Replaces Steam's comparator for our eSortBy ids; undefined lets Steam handle its own. */
export function getComparator(eSortBy: number): Comparator | undefined {
	if (!(eSortBy >= SORT_ID_BASE)) return undefined;
	trackRevision();
	const prop = store.getPropertyBySortId(eSortBy);
	if (!prop) return undefined;
	return (a, b) => {
		try {
			return store.compare(prop, a, b) || compareSortAs(a, b);
		} catch {
			return 0;
		}
	};
}

/** Extra entries for the "Sort by" dropdown, in the same shape Steam uses. */
export function getSortOptions(): { data: number; label: string }[] {
	trackRevision();
	return store.properties.map((p) => ({ data: p.sortId, label: p.name }));
}

export function getSortLabel(eSortBy: number): string | undefined {
	if (!(eSortBy >= SORT_ID_BASE)) return undefined;
	trackRevision();
	return store.getPropertyBySortId(eSortBy)?.name ?? t('sortLabelDeleted');
}

/** Section header in the grid; "" means no header (like Steam's alphabetical sort). */
export function getSectionName(app: AppOverview, eSortBy: number): string {
	trackRevision();
	const prop = store.getPropertyBySortId(eSortBy);
	if (!prop || !app) return '';
	const v = store.getValue(prop.id, app.appid);
	if (v === undefined) return t('sectionNoValue', { prop: prop.name });
	return prop.groupByValue ? `${prop.name}: ${v}` : '';
}

let lastMenuOpen = 0;

/** Menu item handler; Steam may fire both onSelected and onClick for one choice. */
function menuAction(name: string, fn: () => void) {
	return () => {
		if (Date.now() - lastMenuOpen < 500) return;
		lastMenuOpen = Date.now();
		dlog(`menu: ${name}`);
		try {
			fn();
		} catch (e) {
			dlog(`menu: ${name} threw`, e);
		}
	};
}

/**
 * "Sorting" in the game right-click menu (single or multi-select): a submenu with every
 * property and its value, or a plain item that opens the editor when there are none yet.
 */
export function SortPropsMenuItem({
	rgApps,
	MenuItem: SteamMenuItem,
	SubMenu,
}: {
	rgApps?: AppOverview[];
	MenuItem?: ComponentType<any>;
	SubMenu?: ComponentType<any>;
}): ReactNode {
	useStore();
	const Item = SteamMenuItem ?? MenuItem;
	if (!Item || !rgApps?.length || !store.ui.appMenu) return null;
	const appids = rgApps.map((a) => a.appid);
	const open = (propId?: string) => menuAction(`open values for ${appids.join(',')}`, () => openValuesModal(appids, propId));
	// Steam menu items fire onSelected; onClick is a fallback in case this build only wires that.
	if (!SubMenu || !store.properties.length) {
		return (
			<Item onSelected={open()} onClick={open()}>
				{t('menuSorting')}
			</Item>
		);
	}
	return (
		<SubMenu label={t('menuSorting')}>
			{store.properties.map((p) => (
				<Item key={p.id} onSelected={open(p.id)} onClick={open(p.id)}>
					{`${p.name}: ${menuValue(p.id, appids)}`}
				</Item>
			))}
		</SubMenu>
	);
}

function menuValue(propId: string, appids: number[]): string {
	const values = new Set(appids.map((a) => store.getValue(propId, a)));
	if (values.size > 1) return t('menuValueMixed');
	const [v] = values;
	return v === undefined ? '—' : String(v);
}

/** Item injected into a collection's right-click menu (left list header and collection tiles). */
export function CollectionMenuItem({ strCollectionId, MenuItem: SteamMenuItem }: { strCollectionId?: string; MenuItem?: ComponentType<any> }): ReactNode {
	useStore();
	const Item = SteamMenuItem ?? MenuItem;
	if (!Item || !strCollectionId || !store.ui.collectionMenu || !isSortableCollection(strCollectionId)) return null;
	const prop = store.getCollectionProperty(strCollectionId);
	const open = menuAction(`collection sort ${strCollectionId}`, () => openCollectionSortModal(strCollectionId));
	return (
		<Item onSelected={open} onClick={open}>
			{prop ? t('menuCollectionBound', { prop: prop.name }) : t('menuCollection')}
		</Item>
	);
}

/** Toggle next to "sort by recent" above the left game list (Steam passes its tooltip and classes). */
export function GameListSortButton({ Tooltip, classNames }: { Tooltip?: ComponentType<any>; classNames?: Record<string, string> }): ReactNode {
	useStore();
	if (!Tooltip || !store.ui.listButton) return null;
	const bound = store.bindings.length;
	const on = store.sortGameList && bound > 0;
	const tip = bound ? t('listButtonTip', { n: bound, state: t(on ? 'stateOn' : 'stateOff') }) : t('listButtonTipNone');
	const configure = (e: MouseEvent) => {
		e.preventDefault();
		openCollectionSortModal();
	};
	return (
		<Tooltip
			direction="top"
			nDelayShowMS={240}
			toolTipContent={tip}
			className={[classNames?.CheckboxWithImage, on && classNames?.Active].filter(Boolean).join(' ')}
			onClick={() => (bound ? store.setSortGameList(!store.sortGameList) : openCollectionSortModal())}
			onContextMenu={configure}
		>
			{/* Shifted left so the gap to the clock matches the gap between the clock and the play button. */}
			<svg
				viewBox="0 0 24 24"
				width="16"
				height="16"
				fill="none"
				strokeWidth="2.4"
				strokeLinecap="round"
				strokeLinejoin="round"
				style={{ transform: 'translateX(-3px)' }}
			>
				<line x1="6" y1="4" x2="6" y2="19" />
				<polyline points="2.5,15.5 6,19 9.5,15.5" />
				<line x1="12" y1="6" x2="21" y2="6" />
				<line x1="12" y1="12" x2="19" y2="12" />
				<line x1="12" y1="18" x2="16" y2="18" />
			</svg>
		</Tooltip>
	);
}

type RowDropTargetProps = {
	strCollectionId: string;
	className?: string;
	strEligibleClassName?: string;
	strTargetedClassName?: string;
	/** Steam's draggable app, which carries the row's appid. */
	children?: ReactElement<{ appid?: number }>;
};

const rowDropTargets = new WeakMap<object, ComponentType<RowDropTargetProps>>();

/**
 * Replacement for the drop target around each game in the left game list, which normally
 * only adds dropped games to the row's collection. In a bound collection sorted by its
 * property, dropping on a row moves the games there instead. `mod` is Steam's drag-and-drop
 * module; its plain app drop target is recognised by shape, export names being minified.
 */
export function rowDropTarget(SteamTarget: ComponentType<RowDropTargetProps>, mod: Record<string, unknown>): ComponentType<RowDropTargetProps> | undefined {
	try {
		let target = rowDropTargets.get(SteamTarget);
		if (!target) {
			const AppTarget = Object.values(mod).find((e) => typeof e === 'function' && 'OnDragIn' in (e.prototype ?? {}));
			if (!AppTarget) return undefined;
			target = makeRowDropTarget(SteamTarget, AppTarget as ComponentType<any>);
			rowDropTargets.set(SteamTarget, target);
		}
		return target;
	} catch {
		return undefined;
	}
}

function makeRowDropTarget(SteamTarget: ComponentType<RowDropTargetProps>, AppTarget: ComponentType<any>) {
	return function SorterRowDropTarget(props: RowDropTargetProps) {
		useStore();
		const [mark, setMark] = useState<'before' | 'after' | null>(null);
		const { strCollectionId: id, className, children } = props;
		const appid = children?.props?.appid;
		if (!appid || !isReorderable(id)) return <SteamTarget {...props} />;
		return (
			<AppTarget
				strTargetId={`steam-sorter:${id}:${appid}`}
				className={[className, mark && `steam-sorter-drop-${mark}`].filter(Boolean).join(' ')}
				// Without it Steam marks accepting regions with a bare "Active" class.
				strEligibleClassName="steam-sorter-drop-eligible"
				containerRef={injectDropStyles}
				fnBCanAcceptApps={(apps: number[]) => canDropOn(id, appid, apps)}
				fnOnDroppedApps={(apps: number[]) => {
					setMark(null);
					try {
						dropOn(id, appid, apps);
					} catch (e) {
						dlog('drop failed', e);
					}
				}}
				fnOnTargetEntered={() => setMark(dropsAfter(id, appid) ? 'after' : 'before')}
				fnOnTargetLeft={() => setMark(null)}
			>
				{children}
			</AppTarget>
		);
	};
}

/**
 * The insertion line for drag and drop, in the window the game list lives in. A row slot is
 * 26px but the row itself (20px icon + 2px padding) only fills its top 24px, so the middle
 * between two icons is the 2px strip right below a row. The line fills that strip: under the
 * target, or under the row above it (2px above the target). z-index keeps it over neighbours.
 */
const DROP_CSS =
	'.steam-sorter-drop-before,.steam-sorter-drop-after{position:relative;z-index:1}' +
	'.steam-sorter-drop-before{box-shadow:0 -2px 0 0 #1a9fff !important}' +
	'.steam-sorter-drop-after{box-shadow:0 2px 0 0 #1a9fff !important}';

function injectDropStyles(el: HTMLElement | null) {
	const doc = el?.ownerDocument;
	if (!doc) return;
	let style = doc.getElementById('steam-sorter-styles');
	if (!style) {
		style = doc.createElement('style');
		style.id = 'steam-sorter-styles';
		doc.head.appendChild(style);
	}
	// Overwritten, not skipped: a plugin reload may bring newer CSS into the same window.
	if (style.textContent !== DROP_CSS) style.textContent = DROP_CSS;
}

/** Button in the game page header next to the gear / info buttons. */
export function AppPageButton({ overview, menuButtonClassName }: { overview?: AppOverview; menuButtonClassName?: string }): ReactNode {
	useStore();
	if (!overview || !store.ui.pageButton) return null;
	const summary = valueSummary(overview.appid);
	return (
		<div
			className={menuButtonClassName}
			role="button"
			title={t('pageButtonTitle')}
			onClick={() => openValuesModal([overview.appid])}
			style={{ width: 'auto', minWidth: 40, padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap', fontSize: 14 }}
		>
			<span style={{ fontSize: 16 }}>⇅</span>
			{summary && <span>{summary}</span>}
		</div>
	);
}
