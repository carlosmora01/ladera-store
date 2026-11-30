import { Duration } from 'aws-cdk-lib';
import {
  AllowedMethods,
  CachePolicy,
  OriginProtocolPolicy,
  OriginRequestPolicy,
  OriginSslPolicy,
  ViewerProtocolPolicy,
  type BehaviorOptions,
  type IResponseHeadersPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';

import { ORIGIN_VERIFY_HEADER, parameterNames, type Stage } from '../config/names.js';

const API_READ_TIMEOUT = Duration.seconds(30);

export interface ApiBehaviorInput {
  readonly stage: Stage;
  readonly apiDomainName: string;
  readonly responseHeadersPolicy: IResponseHeadersPolicy;
}

/** Lleva todo al API HTTP: sin caché, todos los métodos y con la cabecera secreta de origen. */
export function createApiBehavior(scope: Construct, input: ApiBehaviorInput): BehaviorOptions {
  // CloudFormation resuelve el parámetro en cada despliegue: en la plantilla solo está su nombre.
  const originSecret = StringParameter.valueForStringParameter(
    scope,
    parameterNames(input.stage).originVerifySecret,
  );
  return {
    origin: new HttpOrigin(input.apiDomainName, {
      protocolPolicy: OriginProtocolPolicy.HTTPS_ONLY,
      originSslProtocols: [OriginSslPolicy.TLS_V1_2],
      readTimeout: API_READ_TIMEOUT,
      customHeaders: { [ORIGIN_VERIFY_HEADER]: originSecret },
    }),
    viewerProtocolPolicy: ViewerProtocolPolicy.HTTPS_ONLY,
    allowedMethods: AllowedMethods.ALLOW_ALL,
    cachePolicy: CachePolicy.CACHING_DISABLED,
    originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    responseHeadersPolicy: input.responseHeadersPolicy,
  };
}
