/** Log to the console and to %APPDATA%\SteamSorter\debug.log (Steam has no visible console). */
export function dlog(...parts: unknown[]) {
	const line = parts.map(format).join(' ');
	console.log('[SteamSorter]', line);
	backend.debug_log(line).catch(() => {});
}

function format(p: unknown): string {
	if (p instanceof Error) return `${p.name}: ${p.message}\n${p.stack ?? ''}`;
	if (typeof p === 'string') return p;
	try {
		return JSON.stringify(p);
	} catch {
		return String(p);
	}
}
