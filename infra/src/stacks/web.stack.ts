import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  Function as CloudFrontFunction,
  FunctionCode,
  FunctionEventType,
  FunctionRuntime,
  HeadersFrameOption,
  HeadersReferrerPolicy,
  HttpVersion,
  OriginProtocolPolicy,
  OriginRequestPolicy,
  OriginSslPolicy,
  PriceClass,
  ResponseHeadersPolicy,
  ViewerProtocolPolicy,
  type ResponseCustomHeader,
} from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { Role } from 'aws-cdk-lib/aws-iam';
import { BlockPublicAccess, Bucket, BucketEncryption, ObjectOwnership } from 'aws-cdk-lib/aws-s3';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';

import {
  DEPLOY_ROLE_NAME,
  ORIGIN_VERIFY_HEADER,
  OUTPUTS,
  parameterNames,
  resourceName,
  type Stage,
} from '../config/names.js';
import {
  API_CONTENT_SECURITY_POLICY,
  buildSiteContentSecurityPolicy,
} from '../edge/content-security-policy.js';
import { SPA_REWRITE_FUNCTION_PATH } from '../edge/spa-rewrite.js';

export interface WebStackProps extends StackProps {
  readonly stage: Stage;
  /** `<apiId>.execute-api.<región>.<sufijo>`, de la pila del API. */
  readonly apiDomainName: string;
  /** `https://host[:puerto]` de la pasarela de pagos; va en `connect-src`. */
  readonly gatewayOrigin: string;
}

const API_PATH_PATTERN = '/api/*';
const API_READ_TIMEOUT = Duration.seconds(30);
const HSTS_MAX_AGE = Duration.days(730);
const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=()';

const COMMON_CUSTOM_HEADERS: readonly ResponseCustomHeader[] = [
  { header: 'Permissions-Policy', value: PERMISSIONS_POLICY, override: true },
  { header: 'Cross-Origin-Opener-Policy', value: 'same-origin', override: true },
];

/** El borde: bucket privado, CloudFront con OAC, ruta `/api/*` al API HTTP y cabeceras de seguridad. */
export class WebStack extends Stack {
  readonly bucket: Bucket;
  readonly distribution: Distribution;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    const { stage, apiDomainName, gatewayOrigin, ...stackProps } = props;
    super(scope, id, stackProps);

    this.bucket = new Bucket(this, 'SiteBucket', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      objectOwnership: ObjectOwnership.BUCKET_OWNER_ENFORCED,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const spaRewrite = new CloudFrontFunction(this, 'SpaRewrite', {
      functionName: resourceName(stage, 'spa-rewrite'),
      runtime: FunctionRuntime.JS_2_0,
      code: FunctionCode.fromFile({ filePath: SPA_REWRITE_FUNCTION_PATH }),
    });
    const siteHeaders = this.createHeadersPolicy(
      'SiteHeaders',
      resourceName(stage, 'site-headers'),
      buildSiteContentSecurityPolicy(gatewayOrigin),
    );
    const apiHeaders = this.createHeadersPolicy(
      'ApiHeaders',
      resourceName(stage, 'api-headers'),
      API_CONTENT_SECURITY_POLICY,
      [{ header: 'Cache-Control', value: 'no-store', override: true }],
    );

    // CloudFormation resuelve el parámetro en cada despliegue: en la plantilla solo está su nombre.
    const originSecret = StringParameter.valueForStringParameter(
      this,
      parameterNames(stage).originVerifySecret,
    );
    const apiOrigin = new HttpOrigin(apiDomainName, {
      protocolPolicy: OriginProtocolPolicy.HTTPS_ONLY,
      originSslProtocols: [OriginSslPolicy.TLS_V1_2],
      readTimeout: API_READ_TIMEOUT,
      customHeaders: { [ORIGIN_VERIFY_HEADER]: originSecret },
    });

    this.distribution = new Distribution(this, 'Distribution', {
      comment: resourceName(stage),
      defaultRootObject: 'index.html',
      priceClass: PriceClass.PRICE_CLASS_ALL,
      httpVersion: HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(this.bucket),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
        cachePolicy: CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: siteHeaders,
        functionAssociations: [{ function: spaRewrite, eventType: FunctionEventType.VIEWER_REQUEST }],
      },
      additionalBehaviors: {
        [API_PATH_PATTERN]: {
          origin: apiOrigin,
          viewerProtocolPolicy: ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: AllowedMethods.ALLOW_ALL,
          cachePolicy: CachePolicy.CACHING_DISABLED,
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          responseHeadersPolicy: apiHeaders,
        },
      },
    });

    const deployRole = Role.fromRoleName(this, 'DeployRole', DEPLOY_ROLE_NAME);
    this.bucket.grantReadWrite(deployRole);
    this.distribution.grantCreateInvalidation(deployRole);

    new CfnOutput(this, OUTPUTS.siteUrl, { value: `https://${this.distribution.distributionDomainName}` });
    new CfnOutput(this, OUTPUTS.distributionId, { value: this.distribution.distributionId });
    new CfnOutput(this, OUTPUTS.siteBucketName, { value: this.bucket.bucketName });
  }

  private createHeadersPolicy(
    id: string,
    name: string,
    contentSecurityPolicy: string,
    extraHeaders: readonly ResponseCustomHeader[] = [],
  ): ResponseHeadersPolicy {
    return new ResponseHeadersPolicy(this, id, {
      responseHeadersPolicyName: name,
      securityHeadersBehavior: {
        strictTransportSecurity: {
          accessControlMaxAge: HSTS_MAX_AGE,
          includeSubdomains: false,
          preload: false,
          override: true,
        },
        contentSecurityPolicy: { contentSecurityPolicy, override: true },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
        // `0` apaga el filtro antiguo de los navegadores.
        xssProtection: { protection: false, override: true },
      },
      customHeadersBehavior: { customHeaders: [...COMMON_CUSTOM_HEADERS, ...extraHeaders] },
    });
  }
}
