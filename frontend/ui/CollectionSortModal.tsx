import { useState } from 'react';
import { ConfirmModal, Dropdown, Field } from 'millennium';
import { store, useStore } from '../state';
import { getCollection, sortableCollections } from '../steam';
import { bindCollection } from '../collections';
import { openModal } from './modal';
import { t } from '../i18n';

const NEW_PROPERTY = '__new__';

/** Turn a collection's own order on, off or over to another property. Without an id, pick the collection too. */
export function openCollectionSortModal(collectionId?: string) {
	openModal(<CollectionSortModal fixedId={collectionId} />, 'collection-sort');
}

function CollectionSortModal({ fixedId, closeModal }: { fixedId?: string; closeModal?: () => void }) {
	useStore();
	const collections = sortableCollections();
	const [collectionId, setCollectionId] = useState(
		() => fixedId ?? (collections.find((c) => !store.getBinding(c.id)) ?? collections[0])?.id ?? '',
	);
	const [propId, setPropId] = useState(() => store.getBinding(collectionId)?.propId ?? NEW_PROPERTY);
	const collection = getCollection(collectionId);
	const binding = store.getBinding(collectionId);
	const name = collection?.displayName ?? collectionId;

	// A property orders at most one collection.
	const free = store.properties.filter((p) => {
		const b = store.getBindingForProperty(p.id);
		return !b || b.collectionId === collectionId;
	});

	const apply = () => {
		if (!collection) return;
		const id = propId === NEW_PROPERTY || !store.getProperty(propId) ? store.createProperty(collection.displayName).id : propId;
		bindCollection(collection, id);
	};

	if (!collections.length) {
		return (
			<ConfirmModal
				strTitle={t('collSortTitleAny')}
				strDescription={t('collSortNone')}
				bAlertDialog
				strOKButtonText={t('close')}
				closeModal={closeModal}
			/>
		);
	}

	return (
		<ConfirmModal
			strTitle={fixedId ? t('collSortTitle', { collection: name }) : t('collSortTitleAny')}
			strDescription={
				<div style={{ lineHeight: 1.5 }}>
					<div>{t('collSortHelp')}</div>
					<div style={{ marginTop: 8, opacity: 0.75 }}>{t('collSortHelpList')}</div>
				</div>
			}
			strOKButtonText={t(binding ? 'save' : 'turnOn')}
			strMiddleButtonText={binding ? t('turnOff') : undefined}
			onMiddleButton={binding ? () => store.unbindCollection(collectionId) : undefined}
			strCancelButtonText={t('cancel')}
			bOKDisabled={!collection}
			onOK={apply}
			onCancel={() => {}}
			closeModal={closeModal}
		>
			{!fixedId && (
				<Field label={t('collectionLabel')} childrenContainerWidth="max">
					<Dropdown
						rgOptions={collections.map((c) => {
							const p = store.getCollectionProperty(c.id);
							return { data: c.id, label: p ? t('collectionBoundTo', { collection: c.displayName, prop: p.name }) : c.displayName };
						})}
						selectedOption={collectionId}
						onChange={(o) => {
							setCollectionId(o.data);
							setPropId(store.getBinding(o.data)?.propId ?? NEW_PROPERTY);
						}}
					/>
				</Field>
			)}
			<Field label={t('propertyLabel')} childrenContainerWidth="max">
				<Dropdown
					rgOptions={[
						{ data: NEW_PROPERTY, label: t('newPropertyFor', { name }) },
						...free.map((p) => ({ data: p.id, label: p.name })),
					]}
					selectedOption={propId}
					onChange={(o) => setPropId(o.data)}
				/>
			</Field>
		</ConfirmModal>
	);
}
