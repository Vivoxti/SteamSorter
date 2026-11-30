import { useMemo, useState } from 'react';
import { ConfirmModal, DialogButton } from 'millennium';
import { TextInput } from './TextInput';
import { parseValue } from '../store';
import { getLoadState, store, useStore } from '../state';
import { appName } from '../steam';
import { assignValue } from './actions';
import { openModal } from './modal';
import { openRankingModal } from './RankingModal';
import { t } from '../i18n';

/** Open the sorting values editor for one or several games, optionally focused on one property. */
export function openValuesModal(appids: number[], focusPropId?: string) {
	if (!appids.length) return;
	openModal(<ValuesModal appids={appids} focusPropId={focusPropId} />, 'values');
}

const MIXED = '__mixed__';

/** Initial text per property: the value, '' when unset, MIXED when selected games differ. */
function initialDrafts(appids: number[]): Record<string, string> {
	const out: Record<string, string> = {};
	for (const p of store.properties) {
		const vals = new Set(appids.map((id) => store.getValue(p.id, id)));
		if (vals.size > 1) out[p.id] = MIXED;
		else {
			const v = [...vals][0];
			out[p.id] = v === undefined ? '' : String(v);
		}
	}
	return out;
}

function ValuesModal({ appids, focusPropId, closeModal }: { appids: number[]; focusPropId?: string; closeModal?: () => void }) {
	useStore();
	const initial = useMemo(() => initialDrafts(appids), [appids]);
	const [drafts, setDrafts] = useState<Record<string, string>>(initial);
	const [newName, setNewName] = useState('');

	const title = appids.length === 1 ? appName(appids[0]) : t('valuesSelected', { n: appids.length });
	const textOf = (id: string) => {
		const t = drafts[id] ?? '';
		return t === MIXED ? '' : t;
	};
	const invalid = store.properties.some((p) => parseValue(textOf(p.id)) === undefined);
	// Edits made before the data is read would be overwritten by it.
	const loading = getLoadState().status === 'loading';

	const setDraft = (id: string, text: string) => setDrafts((d) => ({ ...d, [id]: text }));

	const createProperty = () => {
		const name = newName.trim();
		if (!name || loading) return;
		const prop = store.createProperty(name);
		setNewName('');
		setDrafts((d) => ({ ...d, [prop.id]: '' }));
	};

	const apply = async () => {
		for (const p of store.properties) {
			const before = initial[p.id] ?? '';
			const after = drafts[p.id] ?? '';
			if (after === before || after === MIXED) continue;
			const value = parseValue(after);
			if (value === undefined) continue;
			const ok = await assignValue(p.id, appids, value);
			if (!ok) break;
		}
	};

	return (
		<ConfirmModal
			strTitle={t('valuesTitle', { game: title })}
			strDescription={
				loading ? t('valuesLoading') : store.properties.length ? t('valuesHelp') : t('valuesNoProps')
			}
			strOKButtonText={t('save')}
			strCancelButtonText={t('cancel')}
			bOKDisabled={invalid || loading}
			onOK={() => void apply()}
			onCancel={() => {}}
			closeModal={closeModal}
		>
			<div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
				{store.properties.map((p, i) => {
					const entries = store.getEntries(p.id);
					const max = entries.reduce((m, e) => Math.max(m, e.value), -1);
					const min = entries.reduce((m, e) => Math.min(m, e.value), Infinity);
					const next = max + 1;
					const mixed = drafts[p.id] === MIXED;
					const bad = parseValue(textOf(p.id)) === undefined;
					return (
						<div key={p.id} style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
							<div style={{ flex: 1 }}>
								<TextInput
									label={p.name}
									description={
										bad
											? t('valueInvalid')
											: [
													t('games', { n: entries.length }),
													t(p.descending ? 'biggerFirst' : 'smallerFirst'),
													entries.length ? t('valuesRange', { min, max }) : '',
												]
													.filter(Boolean)
													.join(' · ')
									}
									value={textOf(p.id)}
									placeholder={mixed ? t('placeholderMixed') : t('placeholderNone')}
									focusOnMount={focusPropId ? p.id === focusPropId : i === 0}
									onChange={(e) => setDraft(p.id, e.target.value)}
								/>
							</div>
							<DialogButton style={rowButton} onClick={() => setDraft(p.id, String(next))} title={t('nextFreeTitle')}>
								{next}
							</DialogButton>
							<DialogButton style={rowButton} onClick={() => setDraft(p.id, '')} title={t('clearValueTitle')}>
								✕
							</DialogButton>
							<DialogButton
								style={rowButton}
								onClick={() => {
									closeModal?.();
									openRankingModal(p.id);
								}}
								title={t('openListTitle')}
							>
								☰
							</DialogButton>
						</div>
					);
				})}
				<div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, marginTop: 12 }}>
					<div style={{ flex: 1 }}>
						<TextInput
							label={t('newProperty')}
							value={newName}
							placeholder={t('newPropertyPlaceholder')}
							focusOnMount={store.properties.length === 0}
							onChange={(e) => setNewName(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === 'Enter') {
									e.preventDefault();
									e.stopPropagation();
									createProperty();
								}
							}}
						/>
					</div>
					<DialogButton style={{ width: 'auto', minWidth: 120 }} disabled={!newName.trim() || loading} onClick={createProperty}>
						{t('create')}
					</DialogButton>
				</div>
			</div>
		</ConfirmModal>
	);
}

const rowButton = { width: 44, minWidth: 44, padding: '0 6px', marginBottom: 4 } as const;
