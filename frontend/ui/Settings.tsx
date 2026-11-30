import { useEffect, useState } from 'react';
import { ConfirmModal, DialogButton, Field, ToggleField } from 'millennium';
import { TextInput } from './TextInput';
import { CollectionBinding, SortProperty, UiOptions } from '../store';
import { getLoadState, store, useStore } from '../state';
import { getCollection } from '../steam';
import { Key, t } from '../i18n';
import { confirmAction } from './actions';
import { openModal } from './modal';
import { openRankingModal } from './RankingModal';
import { openCollectionSortModal } from './CollectionSortModal';

const uiToggles: [keyof UiOptions, Key][] = [
	['listButton', 'showListButton'],
	['appMenu', 'showAppMenu'],
	['collectionMenu', 'showCollectionMenu'],
	['pageButton', 'showPageButton'],
];

/** Panel shown under Millennium → Plugins → Steam Sorter. */
export function SettingsPanel() {
	useStore();
	const load = getLoadState();
	const [newName, setNewName] = useState('');
	const [dataPath, setDataPath] = useState('');

	useEffect(() => {
		backend.get_data_path().then(setDataPath, () => {});
	}, []);

	const create = () => {
		const name = newName.trim();
		if (!name) return;
		store.createProperty(name);
		setNewName('');
	};

	return (
		<div>
			<Field label={t('howToLabel')} description={t('howTo')} />

			{load.status === 'loading' && <Field label={t('loadingLabel')} description={t('loadingDesc')} />}
			{load.status === 'error' && <Field label={t('loadErrorLabel')} description={t('loadErrorDesc', { error: load.message })} />}

			{store.properties.map((p, i) => (
				<PropertyRow key={p.id} prop={p} first={i === 0} last={i === store.properties.length - 1} />
			))}

			<ToggleField
				label={t('listSortLabel')}
				description={t('listSortDesc')}
				checked={store.sortGameList}
				onChange={(on) => store.setSortGameList(on)}
			/>
			{store.bindings.map((b) => (
				<BindingRow key={b.collectionId} binding={b} />
			))}
			<Field label={t('chooseCollectionLabel')} childrenLayout="below" childrenContainerWidth="max">
				<DialogButton style={{ width: '100%' }} onClick={() => openCollectionSortModal()}>
					{t('chooseCollection')}
				</DialogButton>
			</Field>

			<Field label={t('newProperty')} childrenLayout="below" childrenContainerWidth="max">
				<div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
					<TextInput
						value={newName}
						placeholder={t('propertyNamePlaceholder')}
						onChange={(e) => setNewName(e.target.value)}
						onKeyDown={(e) => e.key === 'Enter' && create()}
					/>
					<DialogButton style={{ width: '100%' }} disabled={!newName.trim()} onClick={create}>
						{t('create')}
					</DialogButton>
				</div>
			</Field>

			<Field label={t('showLabel')} />
			{uiToggles.map(([key, label]) => (
				<ToggleField key={key} label={t(label)} indentLevel={1} checked={store.ui[key]} onChange={(on) => store.setUi(key, on)} />
			))}

			<Field label={t('dataFile')} description={<span style={{ wordBreak: 'break-all' }}>{dataPath || '…'}</span>} childrenLayout="below" childrenContainerWidth="max">
				<DialogButton style={{ width: '100%' }} onClick={() => void backend.open_data_folder()}>
					{t('openFolder')}
				</DialogButton>
			</Field>
		</div>
	);
}

function BindingRow({ binding }: { binding: CollectionBinding }) {
	const collection = getCollection(binding.collectionId);
	const prop = store.getProperty(binding.propId);
	const description = [t('bindingDesc', { prop: prop?.name ?? '?' }), collection && t('games', { n: collection.allApps.length })];
	return (
		<Field
			label={collection ? collection.displayName : t('bindingNotFound')}
			description={description.filter(Boolean).join(' · ')}
			childrenLayout="below"
			childrenContainerWidth="max"
			indentLevel={1}
		>
			<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
				{collection && (
					<DialogButton style={btn} onClick={() => openCollectionSortModal(binding.collectionId)}>
						{t('change')}
					</DialogButton>
				)}
				<DialogButton style={btn} onClick={() => store.unbindCollection(binding.collectionId)}>
					{t('turnOff')}
				</DialogButton>
			</div>
		</Field>
	);
}

function PropertyRow({ prop, first, last }: { prop: SortProperty; first: boolean; last: boolean }) {
	const count = store.getEntries(prop.id).length;
	const binding = store.getBindingForProperty(prop.id);
	const collection = binding && getCollection(binding.collectionId);
	const description = [
		t('games', { n: count }),
		t(prop.descending ? 'biggerFirst' : 'smallerFirst'),
		prop.groupByValue && t('headersShort'),
		collection && t('orderOf', { collection: collection.displayName }),
	];
	return (
		<Field label={prop.name} description={description.filter(Boolean).join(' · ')} childrenLayout="below" childrenContainerWidth="max">
			<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
				<DialogButton style={btn} onClick={() => openRankingModal(prop.id)}>
					{t('list')}
				</DialogButton>
				<DialogButton style={btn} onClick={() => openRenameModal(prop)}>
					{t('rename')}
				</DialogButton>
				<DialogButton style={iconBtn} disabled={first} onClick={() => store.moveProperty(prop.id, -1)} title={t('moveUpTitle')}>
					▲
				</DialogButton>
				<DialogButton style={iconBtn} disabled={last} onClick={() => store.moveProperty(prop.id, 1)} title={t('moveDownTitle')}>
					▼
				</DialogButton>
				<DialogButton
					style={iconBtn}
					title={t('deletePropTitle')}
					onClick={async () => {
						const ok = await confirmAction(
							t('deleteConfirmTitle', { prop: prop.name }),
							t('deleteConfirmDesc', { games: t('games', { n: count }) }),
							t('delete'),
						);
						if (ok) store.deleteProperty(prop.id);
					}}
				>
					🗑
				</DialogButton>
			</div>
		</Field>
	);
}

function openRenameModal(prop: SortProperty) {
	openModal(<RenameModal prop={prop} />, 'rename');
}

function RenameModal({ prop, closeModal }: { prop: SortProperty; closeModal?: () => void }) {
	const [name, setName] = useState(prop.name);
	return (
		<ConfirmModal
			strTitle={t('renameTitle')}
			strOKButtonText={t('save')}
			strCancelButtonText={t('cancel')}
			bOKDisabled={!name.trim()}
			onOK={() => store.updateProperty(prop.id, { name })}
			onCancel={() => {}}
			closeModal={closeModal}
		>
			<TextInput label={t('nameLabel')} value={name} focusOnMount onChange={(e) => setName(e.target.value)} />
		</ConfirmModal>
	);
}

const btn = { width: 'auto', minWidth: 0, padding: '0 14px' } as const;
const iconBtn = { width: 40, minWidth: 40, padding: 0 } as const;
