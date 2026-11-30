// node --test tools/store.test.mts   (Node >= 23 strips the TypeScript types itself)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SORT_ID_BASE, SorterStore, parseValue } from '../frontend/store.ts';

const values = (s: SorterStore, propId: string) => Object.fromEntries(s.getEntries(propId).map((e) => [e.appid, e.value]));

function ladder() {
	const s = new SorterStore();
	const p = s.createProperty('Место');
	s.setValue(p.id, [10], 1);
	s.setValue(p.id, [20], 2);
	s.setValue(p.id, [30], 3);
	return { s, p };
}

test('properties get unique sort ids above Steam range', () => {
	const s = new SorterStore();
	const a = s.createProperty('A');
	const b = s.createProperty('B');
	assert.equal(a.sortId, SORT_ID_BASE);
	assert.equal(b.sortId, SORT_ID_BASE + 1);
	s.deleteProperty(a.id);
	const c = s.createProperty('C');
	assert.equal(c.sortId, SORT_ID_BASE + 2, 'deleted ids are not reused');
});

test('conflict is detected only against other games', () => {
	const { s, p } = ladder();
	assert.deepEqual(s.findConflict(p.id, [40], 2), { value: 2, appids: [20] });
	assert.equal(s.findConflict(p.id, [20], 2), null);
	assert.equal(s.findConflict(p.id, [40], 7), null);
});

test('keep mode allows duplicates', () => {
	const { s, p } = ladder();
	s.setValue(p.id, [40], 2, 'keep');
	assert.deepEqual(values(s, p.id), { 10: 1, 20: 2, 40: 2, 30: 3 });
});

test('shift mode moves everything >= value down by one', () => {
	const { s, p } = ladder();
	s.setValue(p.id, [40], 2, 'shift');
	assert.deepEqual(values(s, p.id), { 10: 1, 40: 2, 20: 3, 30: 4 });
});

test('shift when moving an existing game up the ladder', () => {
	const { s, p } = ladder();
	s.setValue(p.id, [30], 1, 'shift');
	assert.deepEqual(values(s, p.id), { 30: 1, 10: 2, 20: 3 });
});

test('multi-select assignment', () => {
	const { s, p } = ladder();
	s.setValue(p.id, [40, 50], 2, 'shift');
	assert.deepEqual(values(s, p.id), { 10: 1, 40: 2, 50: 2, 20: 3, 30: 4 });
});

test('compact keeps order, ties and the lowest value', () => {
	const s = new SorterStore();
	const p = s.createProperty('R');
	s.setValue(p.id, [1], 3);
	s.setValue(p.id, [2], 7);
	s.setValue(p.id, [3], 7);
	s.setValue(p.id, [4], 20);
	s.compact(p.id);
	assert.deepEqual(values(s, p.id), { 1: 3, 2: 4, 3: 4, 4: 5 });
});

test('swapValues', () => {
	const { s, p } = ladder();
	s.swapValues(p.id, 10, 30);
	assert.deepEqual(values(s, p.id), { 30: 1, 20: 2, 10: 3 });
});

test('compare: valued first, direction respected, ties return 0', () => {
	const s = new SorterStore();
	const asc = s.createProperty('asc');
	const desc = s.createProperty('desc', true);
	for (const p of [asc, desc]) {
		s.setValue(p.id, [1], 5);
		s.setValue(p.id, [2], 9);
		s.setValue(p.id, [4], 9);
	}
	const app = (appid: number) => ({ appid });
	const order = (p: typeof asc) => [1, 2, 3].map(app).sort((a, b) => s.compare(p, a, b)).map((a) => a.appid);
	assert.deepEqual(order(asc), [1, 2, 3]);
	assert.deepEqual(order(desc), [2, 1, 3]);
	assert.equal(s.compare(asc, app(2), app(4)), 0);
	assert.equal(s.compare(asc, app(3), app(5)), 0);
});

test('serialize / load round trip and sanitizing garbage', () => {
	const { s, p } = ladder();
	const t = new SorterStore();
	t.load(JSON.parse(s.serialize()));
	assert.deepEqual(values(t, p.id), values(s, p.id));
	assert.equal(t.getPropertyBySortId(p.sortId)?.name, 'Место');

	const u = new SorterStore();
	u.load({
		properties: [
			{ id: 'x', name: 'ok', sortId: SORT_ID_BASE + 5 },
			{ id: 'y', name: 'steam range', sortId: 4 },
			{ id: 'z', name: 'dup', sortId: SORT_ID_BASE + 5 },
		],
		values: { x: { '1': 3, '2': -1, '3': 1.5, abc: 2 } },
	});
	assert.deepEqual(u.properties.map((q) => q.id), ['x']);
	assert.deepEqual(values(u, 'x'), { 1: 3 });
	assert.equal(u.createProperty('next').sortId, SORT_ID_BASE + 6);
});

/** Collection "c" bound to a fresh property; apps are given in alphabetical order. */
function bound(apps: number[], descending = false) {
	const s = new SorterStore();
	const p = s.createProperty('Порядок', descending);
	s.bindCollection('c', p.id, apps);
	return { s, p };
}

const order = (s: SorterStore, propId: string) => s.getEntries(propId).map((e) => e.appid);

test('binding numbers the collection alphabetically', () => {
	const { s, p } = bound([30, 10, 20]);
	assert.deepEqual(values(s, p.id), { 30: 1, 10: 2, 20: 3 });
	assert.equal(s.getCollectionProperty('c')?.id, p.id);
	assert.deepEqual(s.getBinding('c')?.members, [30, 10, 20]);
});

test('binding keeps existing values first, then the rest alphabetically', () => {
	const s = new SorterStore();
	const p = s.createProperty('Порядок');
	s.setValue(p.id, [20], 7);
	s.setValue(p.id, [40], 2);
	s.bindCollection('c', p.id, [10, 20, 30, 40]);
	assert.deepEqual(order(s, p.id), [40, 20, 10, 30]);
	assert.deepEqual(values(s, p.id), { 40: 1, 20: 2, 10: 3, 30: 4 });
});

test('a "bigger first" property numbers from N down', () => {
	const { s, p } = bound([10, 20, 30], true);
	assert.deepEqual(values(s, p.id), { 10: 3, 20: 2, 30: 1 });
	assert.deepEqual(order(s, p.id), [10, 20, 30]);
});

test('one binding per collection and per property', () => {
	const { s, p } = bound([10]);
	const q = s.createProperty('Другое');
	s.bindCollection('c', q.id, [10]);
	assert.equal(s.bindings.length, 1);
	assert.equal(s.getCollectionProperty('c')?.id, q.id);
	s.bindCollection('d', q.id, [20]);
	assert.deepEqual(s.bindings.map((b) => b.collectionId), ['d']);
	assert.equal(s.getBindingForProperty(p.id), undefined);
});

test('sync: a new game goes last', () => {
	const { s, p } = bound([10, 20, 30]);
	assert.equal(s.syncCollection('c', [10, 15, 20, 30]), true);
	assert.deepEqual(values(s, p.id), { 10: 1, 20: 2, 30: 3, 15: 4 });
	assert.equal(s.syncCollection('c', [10, 15, 20, 30]), false, 'nothing to do the second time');
});

test('sync: a removed game frees its place', () => {
	const { s, p } = bound([10, 20, 30]);
	s.syncCollection('c', [10, 30]);
	assert.deepEqual(values(s, p.id), { 10: 1, 30: 2 });
	assert.deepEqual(s.getBinding('c')?.members, [10, 30]);
});

test('sync: a game that is not loaded yet keeps its place', () => {
	const { s, p } = bound([10, 20, 30]);
	assert.equal(s.syncCollection('c', [10, 30], (appid) => appid !== 20), false);
	assert.deepEqual(values(s, p.id), { 10: 1, 20: 2, 30: 3 });
	s.syncCollection('c', [10, 30, 40], (appid) => appid !== 20);
	assert.deepEqual(s.getBinding('c')?.members, [10, 20, 30, 40]);
	assert.deepEqual(values(s, p.id), { 10: 1, 20: 2, 30: 3, 40: 4 });
});

test('sync: a member whose value was cleared goes last', () => {
	const { s, p } = bound([10, 20, 30]);
	s.clearValue(p.id, [10]);
	s.syncCollection('c', [10, 20, 30]);
	assert.deepEqual(values(s, p.id), { 20: 1, 30: 2, 10: 3 });
});

test('move down drops after the target, move up before it', () => {
	const { s, p } = bound([10, 20, 30, 40]);
	s.moveInCollection('c', [10, 20, 30, 40], [10], 30, true);
	assert.deepEqual(order(s, p.id), [20, 30, 10, 40]);
	s.moveInCollection('c', order(s, p.id), [40], 20, false);
	assert.deepEqual(order(s, p.id), [40, 20, 30, 10]);
	assert.deepEqual(values(s, p.id), { 40: 1, 20: 2, 30: 3, 10: 4 });
});

test('move several games, and games new to the collection', () => {
	const { s, p } = bound([10, 20, 30, 40]);
	s.moveInCollection('c', [10, 20, 30, 40], [10, 30], 40, true);
	assert.deepEqual(order(s, p.id), [20, 40, 10, 30]);
	s.moveInCollection('c', order(s, p.id), [50], 40, false);
	assert.deepEqual(order(s, p.id), [20, 50, 40, 10, 30]);
	assert.ok(s.getBinding('c')?.members.includes(50));
	assert.equal(s.syncCollection('c', [10, 20, 30, 40, 50]), false, 'the dropped game is already placed');
});

test('deleting a bound property drops the binding', () => {
	const { s, p } = bound([10]);
	s.deleteProperty(p.id);
	assert.equal(s.bindings.length, 0);
});

test('bindings survive a round trip, garbage is dropped', () => {
	const { s, p } = bound([10, 20]);
	s.setSortGameList(false);
	const t = new SorterStore();
	t.load(JSON.parse(s.serialize()));
	assert.deepEqual(t.getBinding('c'), { collectionId: 'c', propId: p.id, members: [10, 20] });
	assert.equal(t.sortGameList, false);
	assert.ok(JSON.parse(s.serialize()).savedAt > 0);

	const u = new SorterStore();
	u.load({
		properties: [{ id: 'x', name: 'ok', sortId: SORT_ID_BASE }],
		bindings: [
			{ collectionId: 'a', propId: 'x', members: [1, 1, -2, 'z'] },
			{ collectionId: 'b', propId: 'x', members: [] },
			{ collectionId: 'c', propId: 'missing', members: [] },
		],
	});
	assert.deepEqual(u.bindings, [{ collectionId: 'a', propId: 'x', members: [1] }]);
	assert.equal(u.sortGameList, true, 'on by default');
});

test('ui options: shown by default, saved, garbage ignored', () => {
	const s = new SorterStore();
	assert.deepEqual(s.ui, { listButton: true, appMenu: true, collectionMenu: true, pageButton: true });
	s.setUi('appMenu', false);
	const t = new SorterStore();
	t.load(JSON.parse(s.serialize()));
	assert.equal(t.ui.appMenu, false);
	assert.equal(t.ui.listButton, true);
	const u = new SorterStore();
	u.load({ ui: { listButton: 'no', pageButton: false } });
	assert.deepEqual(u.ui, { listButton: true, appMenu: true, collectionMenu: true, pageButton: false });
});

test('parseValue', () => {
	assert.equal(parseValue(''), null);
	assert.equal(parseValue('  '), null);
	assert.equal(parseValue('0'), 0);
	assert.equal(parseValue(' 42 '), 42);
	assert.equal(parseValue('-1'), undefined);
	assert.equal(parseValue('1.5'), undefined);
	assert.equal(parseValue('abc'), undefined);
});
