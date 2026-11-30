import { Component, ReactElement, ReactNode, cloneElement } from 'react';
import { ConfirmModal, findModuleExport, findSP, showModal } from 'millennium';
import { dlog } from '../debug';
import { t } from '../i18n';

/**
 * showModal options for a dialog inside the library window. Passing a title makes Steam
 * open the modal as a separate OS popup window instead.
 */
const IN_WINDOW = { bHideMainWindowForPopouts: false };

type SteamShowModal = (modal: ReactElement, parent: Window, options?: Record<string, unknown>) => unknown;

/** Steam's own async ShowModal wrapper; fallback when the SDK's showModal is unavailable. */
let steamShowModal: SteamShowModal | null | undefined;
function getSteamShowModal(): SteamShowModal | null {
	if (steamShowModal === undefined) {
		steamShowModal =
			findModuleExport((e: any) => typeof e === 'function' && e.toString().includes('bHideMainWindowForPopouts:!0,...')) ?? null;
	}
	return steamShowModal ?? null;
}

interface SteamPopup {
	m_strName?: string;
	readonly window?: Window;
}

/**
 * The main library window. The SDK's findSP() looks for a gamepad nav tree that this desktop
 * build doesn't have and throws, so ask Steam's popup manager for the "SP Desktop" popup.
 */
function mainWindow(): Window {
	try {
		const pm = (window as unknown as { g_PopupManager?: { GetPopups(): Iterable<SteamPopup> } }).g_PopupManager;
		for (const p of pm?.GetPopups() ?? []) {
			const name = p.m_strName ?? '';
			if (name.startsWith('SP Desktop') && !name.includes('Login') && p.window && !p.window.closed) return p.window;
		}
	} catch (e) {
		dlog('mainWindow: popup manager lookup failed', e);
	}
	try {
		const sp = findSP();
		if (sp) return sp;
	} catch {
		// findSP throws on desktop builds without the gamepad nav tree.
	}
	return window;
}

/** Open a dialog in the main Steam window, logging anything that goes wrong. */
export function openModal(modal: ReactElement, name: string) {
	const el = (
		<ModalBoundary name={name}>
			{modal}
		</ModalBoundary>
	);
	const parent = mainWindow();
	dlog(`openModal(${name}): showModal=${typeof showModal} ConfirmModal=${typeof ConfirmModal} parent=${parent === window ? 'SharedJSContext' : parent.document?.title}`);
	try {
		if (typeof showModal === 'function') {
			showModal(el, parent, IN_WINDOW);
			return;
		}
		dlog(`openModal(${name}): SDK showModal is ${typeof showModal}, trying Steam's own`);
	} catch (e) {
		dlog(`openModal(${name}): SDK showModal threw`, e);
	}
	try {
		const fallback = getSteamShowModal();
		if (!fallback) {
			dlog(`openModal(${name}): no way to show a modal found`);
			return;
		}
		void Promise.resolve(fallback(el, parent, { bNeverPopOut: true })).catch((e) => dlog(`openModal(${name}): fallback rejected`, e));
	} catch (e) {
		dlog(`openModal(${name}): fallback threw`, e);
	}
}

/**
 * Steam injects closeModal into the element it is given; forward it to the real dialog and
 * catch render errors so they end up in debug.log instead of silently showing nothing.
 */
class ModalBoundary extends Component<{ name: string; children: ReactElement; closeModal?: () => void }, { error: Error | null }> {
	state = { error: null as Error | null };

	static getDerivedStateFromError(error: Error) {
		return { error };
	}

	componentDidCatch(error: Error) {
		dlog(`modal ${this.props.name} crashed while rendering`, error);
	}

	render(): ReactNode {
		if (this.state.error) {
			return (
				<div style={{ padding: 24, background: '#1b2838', color: '#fff', maxWidth: 520 }} onClick={() => this.props.closeModal?.()}>
					{t('modalCrashed', { error: String(this.state.error.message) })}
				</div>
			);
		}
		const child = this.props.children as ReactElement<{ closeModal?: () => void }>;
		const own = child.props.closeModal;
		return cloneElement(child, {
			closeModal: () => {
				own?.();
				this.props.closeModal?.();
			},
		});
	}
}
