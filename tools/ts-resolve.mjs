// Lets `node --test` load the frontend's extensionless relative imports ('./locales/en'),
// which the bundler resolves on its own. Used via `node --import ./tools/ts-resolve.mjs`.
import { registerHooks } from 'node:module';

registerHooks({
	resolve(specifier, context, nextResolve) {
		try {
			return nextResolve(specifier, context);
		} catch (e) {
			if (specifier.startsWith('.') && !/\.\w+$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
			throw e;
		}
	},
});
