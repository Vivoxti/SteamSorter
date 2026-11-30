// UI strings in the language Steam is set to. No Steam / Millennium imports here, apart
// from the global SteamClient read once at startup.
import { en } from './locales/en';
import { ru } from './locales/ru';
import { uk } from './locales/uk';
import { de } from './locales/de';
import { fr } from './locales/fr';
import { es } from './locales/es';
import { pt } from './locales/pt';
import { pl } from './locales/pl';
import { it } from './locales/it';
import { tr } from './locales/tr';
import { zh } from './locales/zh';
import { ja } from './locales/ja';
import { ko } from './locales/ko';

export type Key = keyof typeof en;
/** Count-dependent text, picked with Intl.PluralRules; `{n}` is the count. */
export type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type Entry = string | Plural;
export type Locale = Record<Key, Entry>;

const locales: Record<string, Locale> = { en, ru, uk, de, fr, es, pt, pl, it, tr, zh, ja, ko };

/** Steam's language names (SteamClient.Settings.GetCurrentLanguage) to our locale codes. */
const steamLanguages: Record<string, string> = {
	english: 'en',
	russian: 'ru',
	ukrainian: 'uk',
	german: 'de',
	french: 'fr',
	spanish: 'es',
	latam: 'es',
	brazilian: 'pt',
	portuguese: 'pt',
	polish: 'pl',
	italian: 'it',
	turkish: 'tr',
	schinese: 'zh',
	tchinese: 'zh',
	japanese: 'ja',
	koreana: 'ko',
};

let lang = 'en';
let plurals = new Intl.PluralRules('en');
const listeners = new Set<() => void>();

export function language(): string {
	return lang;
}

/** Accepts a locale code, a BCP 47 tag ("pt-BR") or a Steam language name ("koreana"). */
export function setLanguage(name: string) {
	const code = steamLanguages[name] ?? name.toLowerCase().split(/[-_]/)[0];
	const next = locales[code] ? code : 'en';
	if (next === lang) return;
	lang = next;
	plurals = new Intl.PluralRules(lang);
	listeners.forEach((fn) => fn());
}

export function onLanguageChange(fn: () => void): () => void {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

/** Start with the UI locale, then switch to Steam's own language setting once it answers. */
export function detectLanguage() {
	try {
		setLanguage(navigator.language || 'en');
	} catch {
		// Keep English.
	}
	const client = (window as unknown as { SteamClient?: { Settings?: { GetCurrentLanguage?(): Promise<string> } } }).SteamClient;
	client?.Settings?.GetCurrentLanguage?.()
		.then((name) => name && setLanguage(name))
		.catch(() => {});
}

/** Text for `key` with `{param}` placeholders filled in; plural entries use `params.n`. */
export function t(key: Key, params: Record<string, string | number> = {}): string {
	const entry = locales[lang]?.[key] ?? en[key];
	const text = typeof entry === 'string' ? entry : (entry[plurals.select(Number(params.n))] ?? entry.other);
	return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}
