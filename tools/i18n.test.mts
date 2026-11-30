// node --test tools/i18n.test.mts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { language, setLanguage, t } from '../frontend/i18n.ts';
import { en } from '../frontend/locales/en.ts';
import { ru } from '../frontend/locales/ru.ts';
import { uk } from '../frontend/locales/uk.ts';
import { de } from '../frontend/locales/de.ts';
import { fr } from '../frontend/locales/fr.ts';
import { es } from '../frontend/locales/es.ts';
import { pt } from '../frontend/locales/pt.ts';
import { pl } from '../frontend/locales/pl.ts';
import { it } from '../frontend/locales/it.ts';
import { tr } from '../frontend/locales/tr.ts';
import { zh } from '../frontend/locales/zh.ts';
import { ja } from '../frontend/locales/ja.ts';
import { ko } from '../frontend/locales/ko.ts';

const locales = { ru, uk, de, fr, es, pt, pl, it, tr, zh, ja, ko };
const texts = (e: unknown): string[] => (typeof e === 'string' ? [e] : Object.values(e as object));
const placeholders = (e: unknown) => [...new Set(texts(e).flatMap((s) => s.match(/\{\w+\}/g) ?? []))].sort();

test('every locale uses the same placeholders as English', () => {
	for (const [code, locale] of Object.entries(locales)) {
		for (const key of Object.keys(en) as (keyof typeof en)[]) {
			assert.deepEqual(placeholders(locale[key]), placeholders(en[key]), `${code}.${key}`);
		}
	}
});

test('Steam language names and BCP 47 tags pick a locale, unknown ones fall back to English', () => {
	setLanguage('koreana');
	assert.equal(language(), 'ko');
	setLanguage('pt-BR');
	assert.equal(language(), 'pt');
	setLanguage('latam');
	assert.equal(language(), 'es');
	setLanguage('thai');
	assert.equal(language(), 'en');
});

test('plural forms and placeholders', () => {
	setLanguage('russian');
	assert.equal(t('games', { n: 1 }), '1 игра');
	assert.equal(t('games', { n: 3 }), '3 игры');
	assert.equal(t('games', { n: 11 }), '11 игр');
	assert.equal(t('menuCollectionBound', { prop: 'Рейтинг' }), 'Сортировка: Рейтинг');
	setLanguage('english');
	assert.equal(t('games', { n: 1 }), '1 game');
	assert.equal(t('games', { n: 2 }), '2 games');
	assert.equal(t('andMore', { list: 'A, B', n: 4 }), 'A, B and 4 more');
});
