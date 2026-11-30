// CLI de la prueba de humo: `npm run smoke -w infra -- --site <SiteUrl> --api <ApiEndpoint>`.
import { parseArgs } from 'node:util';

import { formatSmokeResult, runSmokeChecks } from '../src/ops/smoke-checks.js';
import type { SmokeInput } from '../src/ops/smoke-checks.js';

const USAGE =
  'Usage: npm run smoke -w infra -- --site <SiteUrl> --api <ApiEndpoint> [--public-api <PublicApiUrl>] [--domain <domain>]';

type Options = Pick<SmokeInput, 'siteUrl' | 'apiEndpoint' | 'publicApiUrl' | 'domain'>;

const given = (value: string | undefined): value is string => value !== undefined && value !== '';

function parseOptions(): Options | undefined {
  try {
    const { values } = parseArgs({
      options: {
        site: { type: 'string' },
        api: { type: 'string' },
        'public-api': { type: 'string' },
        domain: { type: 'string' },
      },
    });
    const { site, api, domain } = values;
    const publicApi = values['public-api'];
    if (!given(site) || !given(api)) return undefined;
    // Una opción opcional que llega vacía es un error de uso, no «sin dominio».
    if ((publicApi !== undefined && !given(publicApi)) || (domain !== undefined && !given(domain))) {
      return undefined;
    }
    return { siteUrl: site, apiEndpoint: api, publicApiUrl: publicApi, domain };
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
  const results = await runSmokeChecks(options);
  for (const result of results) console.log(formatSmokeResult(result));
  if (results.some((result) => !result.ok)) process.exitCode = 1;
}
