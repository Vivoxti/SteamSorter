import { ConfirmModal } from 'millennium';
import { openModal } from './modal';
import { ConflictMode, SortProperty } from '../store';
import { store } from '../state';
import { appName } from '../steam';
import { t } from '../i18n';

/** Names for a short human-readable list: "A, B, C and 4 more". */
export function nameList(appids: number[], max = 3): string {
	const names = appids.slice(0, max).map(appName);
	const rest = appids.length - names.length;
	return rest > 0 ? t('andMore', { list: names.join(', '), n: rest }) : names.join(', ');
}

function askConflict(prop: SortProperty, value: number, clashing: number[]): Promise<ConflictMode | null> {
	return new Promise((resolve) => {
		let settled = false;
		const settle = (v: ConflictMode | null) => {
			if (settled) return;
			settled = true;
			resolve(v);
		};
		openModal(
			<ConfirmModal
				strTitle={t('conflictTitle', { prop: prop.name, value })}
				strDescription={
					<div style={{ lineHeight: 1.5 }}>
						<div>{t('conflictTakenBy', { value, games: nameList(clashing, 5) })}</div>
						<div style={{ marginTop: 8, opacity: 0.75 }}>{t('conflictHelp', { value })}</div>
					</div>
				}
				strOKButtonText={t('conflictShift')}
				strMiddleButtonText={t('conflictKeep')}
				strCancelButtonText={t('cancel')}
				onOK={() => settle('shift')}
				onMiddleButton={() => settle('keep')}
				onCancel={() => settle(null)}
				// Deferred: if Steam closes the dialog before firing onOK, the button choice still wins.
				closeModal={() => setTimeout(() => settle(null))}
			/>,
			'confirm',
		);
	});
}

/**
 * Set (or clear, when value is null) a property for some games, asking the user what to
 * do when another game already holds the same number. Resolves false if cancelled.
 */
export async function assignValue(propId: string, appids: number[], value: number | null): Promise<boolean> {
	const prop = store.getProperty(propId);
	if (!prop || !appids.length) return false;
	if (value === null) {
		store.clearValue(propId, appids);
		return true;
	}
	const conflict = store.findConflict(propId, appids, value);
	let mode: ConflictMode = 'keep';
	if (conflict) {
		const choice = await askConflict(prop, value, conflict.appids);
		if (!choice) return false;
		mode = choice;
	}
	store.setValue(propId, appids, value, mode);
	return true;
}

export function confirmAction(title: string, description: string, okText: string): Promise<boolean> {
	return new Promise((resolve) => {
		let settled = false;
		const settle = (v: boolean) => {
			if (!settled) {
				settled = true;
				resolve(v);
			}
		};
		openModal(
			<ConfirmModal
				strTitle={title}
				strDescription={description}
				strOKButtonText={okText}
				strCancelButtonText={t('cancel')}
				bDestructiveWarning
				onOK={() => settle(true)}
				onCancel={() => settle(false)}
				closeModal={() => setTimeout(() => settle(false))}
			/>,
			'confirm',
		);
	});
}

/** Short summary like "Rating 7 · Place 3" for a single game. */
export function valueSummary(appid: number): string {
	return store.properties
		.map((p) => {
			const v = store.getValue(p.id, appid);
			return v === undefined ? null : `${p.name} ${v}`;
		})
		.filter(Boolean)
		.join(' · ');
}
