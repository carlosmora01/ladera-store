import { Distribution, HttpVersion, PriceClass, SecurityPolicyProtocol } from 'aws-cdk-lib/aws-cloudfront';
import { Construct } from 'constructs';

import type { CustomDomain } from '../config/deploy-config.js';
import { API_SUBDOMAIN, EDGE_RESOURCES, resourceName, type Stage } from '../config/names.js';
import { createApiBehavior } from './api-behavior.js';
import { addAliasRecords, createDnsCertificate, hostName, importHostedZone } from './custom-domain.js';
import { createApiHeadersPolicy } from './security-headers.js';

export interface ApiEdgeProps {
  readonly stage: Stage;
  /** Dominio `execute-api` del API HTTP. */
  readonly apiDomainName: string;
  readonly customDomain: CustomDomain;
}

/** `api.<dominio>`: una distribución propia que lleva todo al API HTTP. */
export class ApiEdge extends Construct {
  readonly distribution: Distribution;

  constructor(scope: Construct, id: string, props: ApiEdgeProps) {
    super(scope, id);
    const { stage, apiDomainName, customDomain } = props;
    const apiHost = hostName(customDomain, API_SUBDOMAIN);
    const zone = importHostedZone(this, customDomain);
    const headers = createApiHeadersPolicy(
      this,
      'Headers',
      resourceName(stage, EDGE_RESOURCES.apiEdgeHeaders),
    );

    this.distribution = new Distribution(this, 'Distribution', {
      comment: resourceName(stage, EDGE_RESOURCES.apiEdge),
      priceClass: PriceClass.PRICE_CLASS_ALL,
      httpVersion: HttpVersion.HTTP2_AND_3,
      domainNames: [apiHost],
      certificate: createDnsCertificate(this, 'Certificate', zone, apiHost),
      minimumProtocolVersion: SecurityPolicyProtocol.TLS_V1_2_2021,
      defaultBehavior: createApiBehavior(this, { stage, apiDomainName, responseHeadersPolicy: headers }),
    });

    addAliasRecords(this, zone, [apiHost], this.distribution);
  }
}
