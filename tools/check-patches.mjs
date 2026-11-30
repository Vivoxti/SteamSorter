// Dry-runs backend/patches.json against the installed Steam UI the same way Millennium's
// patch engine does (first `find` match scopes a region, transforms replace inside it),
// then syntax-checks the result. Run after every Steam update:
//   node tools/check-patches.mjs [path\to\Steam] [--write out-dir]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execSync } from 'node:child_process';

const args = process.argv.slice(2);
const writeIdx = args.indexOf('--write');
const outDir = writeIdx >= 0 ? args.splice(writeIdx, 2)[1] : null;
const steamPath = args[0] ?? detectSteamPath();
const steamui = path.join(steamPath, 'steamui');

const { patches } = JSON.parse(fs.readFileSync(new URL('../backend/patches.json', import.meta.url), 'utf8'));

// Millennium converts \N to $N and escapes literal $ (see loopback/src/engine.rs re2_to_rust_rep).
const toJsReplacement = (s) => s.replace(/\$/g, '$$$$').replace(/\\(\d)/g, '$$$1');

const files = fs.readdirSync(steamui).filter((f) => f.endsWith('.js')).map((f) => path.join(steamui, f));
let failed = false;

// Millennium 3.6 writes the patch list into a pipe before starting steamwebhelper, so a list
// bigger than the pipe buffer (~4 KB) blocks it and Steam never opens. 3015 bytes worked,
// 5155 did not; stay under 3000.
const PATCH_BUDGET = 3000;
const patchBytes = JSON.stringify(patches.map(({ file, find, transforms }) => ({ file, find, transforms }))).length;
if (patchBytes > PATCH_BUDGET) {
	console.log(`✗ patch list is ${patchBytes} bytes, over the ${PATCH_BUDGET}-byte budget: Steam would hang on start`);
	failed = true;
} else {
	console.log(`✓ patch list ${patchBytes}/${PATCH_BUDGET} bytes`);
}

// In Rust's replacement syntax "$1x" names a group "1x", so a group reference must not be
// followed by a letter, digit or underscore.
for (const p of patches) {
	for (const t of p.transforms) {
		if (/\\\d\w/.test(t.replace)) {
			console.log(`✗ ${p.id}: replacement has a group reference followed by a word character: ${t.replace}`);
			failed = true;
		}
	}
}

for (const file of files) {
	const relevant = patches.filter((p) => new RegExp(p.file).test(file));
	if (!relevant.length) continue;

	let buf = fs.readFileSync(file, 'utf8');
	console.log(`\n${path.basename(file)} (${(buf.length / 1024).toFixed(0)} KB)`);

	for (const p of relevant) {
		const find = new RegExp(p.find, 'g');
		const hits = [...buf.matchAll(find)];
		if (!hits.length) {
			console.log(`  ✗ ${p.id}: find pattern has no match`);
			failed = true;
			continue;
		}
		const from = hits[0].index;
		const to = from + hits[0][0].length;
		let region = buf.slice(from, to);
		const before = region;
		for (const t of p.transforms) {
			const re = new RegExp(t.match, 'g');
			const n = (region.match(re) ?? []).length;
			if (!n) {
				console.log(`  ✗ ${p.id}: transform /${t.match}/ has no match in region`);
				failed = true;
			}
			region = region.replace(re, toJsReplacement(t.replace));
		}
		buf = buf.slice(0, from) + region + buf.slice(to);
		const warn = hits.length > 1 ? `  (warning: find matched ${hits.length}x, only the first is used)` : '';
		console.log(`  ✓ ${p.id}${warn}`);
		if (process.env.VERBOSE) console.log(`      - ${before}\n      + ${region}`);
	}

	try {
		new vm.Script(buf, { filename: path.basename(file) });
		console.log('  ✓ syntax ok');
	} catch (e) {
		console.log(`  ✗ syntax error after patching: ${e.message}`);
		failed = true;
	}
	if (outDir) {
		fs.mkdirSync(outDir, { recursive: true });
		fs.writeFileSync(path.join(outDir, path.basename(file)), buf);
	}
}

process.exit(failed ? 1 : 0);

function detectSteamPath() {
	try {
		const out = execSync('reg query "HKCU\\Software\\Valve\\Steam" /v SteamPath', { encoding: 'utf8' });
		const m = out.match(/SteamPath\s+REG_SZ\s+(.+)/);
		if (m) return m[1].trim();
	} catch {}
	return 'C:\\Program Files (x86)\\Steam';
}
