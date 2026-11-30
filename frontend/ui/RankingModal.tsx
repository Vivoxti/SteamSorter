import { CSSProperties, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmModal, DialogButton } from 'millennium';
import { TextInput } from './TextInput';
import { parseValue } from '../store';
import { store, useStore } from '../state';
import { AppOverview, appIconUrl, compareSortAs, getApp, libraryApps } from '../steam';
import { assignValue } from './actions';
import { openModal } from './modal';
import { t } from '../i18n';

export function openRankingModal(propId: string) {
	openModal(<RankingModal propId={propId} />, 'ranking');
}

interface Row {
	appid: number;
	value: number;
	app: AppOverview | null;
}

function RankingModal({ propId, closeModal }: { propId: string; closeModal?: () => void }) {
	useStore();
	const prop = store.getProperty(propId);
	const [query, setQuery] = useState('');
	const [focusAppid, setFocusAppid] = useState<number | null>(null);

	const rows: Row[] = prop
		? store
				.getEntries(propId)
				.map((e) => ({ ...e, app: getApp(e.appid) }))
				.sort((a, b) => {
					const byValue = prop.descending ? b.value - a.value : a.value - b.value;
					if (byValue || !a.app || !b.app) return byValue || a.appid - b.appid;
					return compareSortAs(a.app, b.app);
				})
		: [];
	const max = rows.reduce((m, r) => Math.max(m, r.value), 0);

	const results = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q || !prop) return [];
		return libraryApps()
			.filter((a) => store.getValue(propId, a.appid) === undefined && a.display_name?.toLowerCase().includes(q))
			.slice(0, 8);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [query, propId, store.revision]);

	if (!prop) {
		return <ConfirmModal strTitle={t('rankingDeleted')} bAlertDialog strOKButtonText={t('close')} closeModal={closeModal} />;
	}

	const add = async (appid: number) => {
		const ok = await assignValue(propId, [appid], rows.length ? max + 1 : 1);
		if (ok) setFocusAppid(appid);
	};

	/** Move a row one step up/down in the displayed order. */
	const move = (index: number, dir: -1 | 1) => {
		const self = rows[index];
		const other = rows[index + dir];
		if (!self || !other) return;
		if (self.value !== other.value) {
			store.swapValues(propId, self.appid, other.appid);
			return;
		}
		// Tie: push the one that should end up lower out of the tie (and everything below it).
		const upper = dir === -1 ? self : other;
		const v = self.value;
		store.setValue(propId, [upper.appid], prop.descending ? v + 1 : v, 'shift');
	};

	return (
		<ConfirmModal
			strTitle={t('rankingTitle', { prop: prop.name })}
			strDescription={t('rankingDesc', { games: t('games', { n: rows.length }), order: t(prop.descending ? 'biggerFirstLong' : 'smallerFirstLong') })}
			bAlertDialog
			bAllowFullSize
			strOKButtonText={t('done')}
			onOK={() => {}}
			closeModal={closeModal}
		>
			<div style={{ display: 'flex', gap: 8, margin: '8px 0', flexWrap: 'wrap' }}>
				<DialogButton style={toolbarButton} onClick={() => store.updateProperty(propId, { descending: !prop.descending })}>
					{t(prop.descending ? 'orderDesc' : 'orderAsc')}
				</DialogButton>
				<DialogButton style={toolbarButton} onClick={() => store.updateProperty(propId, { groupByValue: !prop.groupByValue })}>
					{t(prop.groupByValue ? 'headersOn' : 'headersOff')}
				</DialogButton>
				<DialogButton style={toolbarButton} disabled={!rows.length} onClick={() => store.compact(propId)} title={t('compactTitle')}>
					{t('compact')}
				</DialogButton>
			</div>

			<TextInput label={t('addGame')} value={query} placeholder={t('addGamePlaceholder')} onChange={(e) => setQuery(e.target.value)} onKeyDown={swallowEnter} />
			{results.length > 0 && (
				<div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 }}>
					{results.map((a) => (
						<div key={a.appid} style={rowStyle}>
							<Icon app={a} />
							<div style={nameStyle}>{a.display_name}</div>
							<DialogButton style={{ ...smallButton, width: 'auto', padding: '0 12px' }} onClick={() => void add(a.appid)}>
								+ {rows.length ? max + 1 : 1}
							</DialogButton>
						</div>
					))}
				</div>
			)}

			<div style={{ maxHeight: '55vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2, marginTop: 8 }}>
				{!rows.length && <div style={{ opacity: 0.6, padding: 8 }}>{t('rankingEmpty')}</div>}
				{rows.map((r, i) => (
					<div key={r.appid} style={{ ...rowStyle, background: r.appid === focusAppid ? 'rgba(26,159,255,0.15)' : rowStyle.background }}>
						<ValueInput propId={propId} appid={r.appid} value={r.value} autoFocus={r.appid === focusAppid} />
						<Icon app={r.app} />
						<div style={nameStyle}>{r.app?.display_name ?? `App ${r.appid}`}</div>
						<DialogButton style={smallButton} disabled={i === 0} onClick={() => move(i, -1)} title={t('moveUp')}>
							▲
						</DialogButton>
						<DialogButton style={smallButton} disabled={i === rows.length - 1} onClick={() => move(i, 1)} title={t('moveDown')}>
							▼
						</DialogButton>
						<DialogButton style={smallButton} onClick={() => store.clearValue(propId, [r.appid])} title={t('removeFromList')}>
							✕
						</DialogButton>
					</div>
				))}
			</div>
		</ConfirmModal>
	);
}

function ValueInput({ propId, appid, value, autoFocus }: { propId: string; appid: number; value: number; autoFocus?: boolean }) {
	const [text, setText] = useState(String(value));
	const ref = useRef<HTMLInputElement>(null);
	useEffect(() => setText(String(value)), [value]);
	useEffect(() => {
		if (autoFocus) ref.current?.select();
	}, [autoFocus]);

	const commit = async () => {
		const v = parseValue(text);
		if (v === undefined || v === value) {
			setText(String(value));
			return;
		}
		const ok = await assignValue(propId, [appid], v);
		if (!ok) setText(String(value));
	};

	const invalid = parseValue(text) === undefined;
	return (
		<input
			ref={ref}
			className="DialogInput DialogTextInputBase"
			style={{ ...inputStyle, borderColor: invalid ? '#c0392b' : 'transparent' }}
			value={text}
			inputMode="numeric"
			onChange={(e) => setText(e.target.value)}
			onBlur={() => void commit()}
			onKeyDown={(e) => {
				if (e.key === 'Enter') {
					swallowEnter(e);
					void commit();
				} else if (e.key === 'Escape') {
					e.stopPropagation();
					setText(String(value));
				}
			}}
		/>
	);
}

function Icon({ app }: { app: AppOverview | null }) {
	const url = appIconUrl(app);
	return url ? <img src={url} style={iconStyle} /> : <div style={iconStyle} />;
}

/** Enter inside a ConfirmModal would submit (and close) it. */
function swallowEnter(e: KeyboardEvent) {
	if (e.key === 'Enter') {
		e.preventDefault();
		e.stopPropagation();
	}
}

const rowStyle: CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	gap: 8,
	padding: '3px 6px',
	borderRadius: 3,
	background: 'rgba(255,255,255,0.03)',
};
const nameStyle: CSSProperties = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const iconStyle: CSSProperties = { width: 24, height: 24, flex: '0 0 24px', borderRadius: 2, background: 'rgba(255,255,255,0.06)' };
const inputStyle: CSSProperties = {
	width: 64,
	flex: '0 0 64px',
	padding: '4px 6px',
	textAlign: 'right',
	border: '1px solid transparent',
	borderRadius: 3,
	background: 'rgba(0,0,0,0.35)',
	color: 'inherit',
	fontSize: 14,
};
const smallButton: CSSProperties = { width: 36, minWidth: 36, height: 28, padding: 0, lineHeight: '28px' };
const toolbarButton: CSSProperties = { width: 'auto', padding: '0 14px' };
