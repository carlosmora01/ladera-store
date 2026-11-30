// CLI de la prueba de humo: `npm run smoke -w infra -- --site <SiteUrl> --api <ApiEndpoint>`.
import { parseArgs } from 'node:util';

import { formatSmokeResult, runSmokeChecks } from '../src/ops/smoke-checks.js';

const USAGE = 'Usage: npm run smoke -w infra -- --site <SiteUrl> --api <ApiEndpoint>';

function parseOptions(): { site: string; api: string } | undefined {
  try {
    const { values } = parseArgs({ options: { site: { type: 'string' }, api: { type: 'string' } } });
    const { site, api } = values;
    return site !== undefined && site !== '' && api !== undefined && api !== '' ? { site, api } : undefined;
  } catch {
    // El mensaje de parseArgs repite lo escrito: solo se muestra el uso.
    return undefined;
  }
}

const options = parseOptions();
if (options === undefined) {
  console.error(USAGE);
  process.exitCode = 1;
} else {
  const results = await runSmokeChecks({ siteUrl: options.site, apiEndpoint: options.api });
  for (const result of results) console.log(formatSmokeResult(result));
  if (results.some((result) => !result.ok)) process.exitCode = 1;
}
