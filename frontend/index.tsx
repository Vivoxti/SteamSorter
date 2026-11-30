import { definePlugin } from 'millennium';
import { loadStore } from './state';
import { startCollectionSync } from './collections';
import { SettingsPanel } from './ui/Settings';
import * as hooks from './hooks';
import { detectLanguage } from './i18n';

// Steam's patched sp.js calls these as window.__ssrt.<name> (see backend/patches.json). The name
// is short on purpose: the whole patch list has to stay small or Steam does not start.
(window as unknown as { __ssrt?: typeof hooks }).__ssrt = hooks;

export default definePlugin(() => {
	detectLanguage();
	void loadStore();
	startCollectionSync();
	return {
		title: 'Steam Sorter',
		icon: <span style={{ fontSize: 16, lineHeight: '16px' }}>⇅</span>,
		content: <SettingsPanel />,
	};
});
