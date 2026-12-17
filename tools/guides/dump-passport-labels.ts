// Dumps shipped Passport UI labels (ar, en, fr, es) as JSON on stdout.
// Build+run (see tools/guides/README.md): esbuild bundles this file, node runs it.
import { DICTS } from '../../apps/passport-ui/src/i18n';
process.stdout.write(JSON.stringify(DICTS));
