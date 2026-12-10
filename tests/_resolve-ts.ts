/**
 * The source files import each other without extensions (`'../shared/preorder'`), the way
 * Vite and Wrangler (moduleResolution "bundler") resolve them. Node's ESM loader does not
 * guess extensions, so this hook retries a relative, extension-less specifier as `.ts`.
 * Import this file first, then load source modules with `await import(...)`: static imports
 * are resolved before any module body runs, so they would miss the hook.
 */
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      const relative = specifier.startsWith('./') || specifier.startsWith('../');
      if (relative && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
      throw err;
    }
  },
});
