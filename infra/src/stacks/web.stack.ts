import { CfnOutput, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import type { ICertificate } from 'aws-cdk-lib/aws-certificatemanager';
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  Function as CloudFrontFunction,
  FunctionCode,
  FunctionEventType,
  FunctionRuntime,
  HttpVersion,
  PriceClass,
  SecurityPolicyProtocol,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { PolicyStatement, Role } from 'aws-cdk-lib/aws-iam';
import type { IHostedZone } from 'aws-cdk-lib/aws-route53';
import { BlockPublicAccess, Bucket, BucketEncryption, ObjectOwnership } from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';

import type { CustomDomain } from '../config/deploy-config.js';
import {
  DEPLOY_ROLE_NAME,
  EDGE_RESOURCES,
  OUTPUTS,
  WWW_SUBDOMAIN,
  resourceName,
  type Stage,
} from '../config/names.js';
import { createApiBehavior } from '../constructs/api-behavior.js';
import {
  addAliasRecords,
  createDnsCertificate,
  hostName,
  importHostedZone,
} from '../constructs/custom-domain.js';
import {
  createApiHeadersPolicy,
  createOpenApiHeadersPolicy,
  createSiteHeadersPolicy,
} from '../constructs/security-headers.js';
import { SPA_REWRITE_FUNCTION_PATH } from '../edge/spa-rewrite.js';

export interface WebStackProps extends StackProps {
  readonly stage: Stage;
  /** `<apiId>.execute-api.<región>.<sufijo>`, de la pila del API. */
  readonly apiDomainName: string;
  /** `https://host[:puerto]` de la pasarela de pagos; va en `connect-src`. */
  readonly gatewayOrigin: string;
  /** Con dominio propio, la tienda sirve en `<dominio>` y `www.<dominio>`. */
  readonly customDomain?: CustomDomain;
}

interface SiteDomain {
  readonly zone: IHostedZone;
  readonly names: readonly string[];
  readonly certificate: ICertificate;
}

const API_PATH_PATTERN = '/api/*';
const OPENAPI_PATH_PATTERN = '/openapi.json';

/** El borde: bucket privado, CloudFront con OAC, ruta `/api/*` al API HTTP y cabeceras de seguridad. */
export class WebStack extends Stack {
  readonly bucket: Bucket;
  readonly distribution: Distribution;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    const { stage, apiDomainName, gatewayOrigin, customDomain, ...stackProps } = props;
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
      functionName: resourceName(stage, EDGE_RESOURCES.spaRewrite),
      runtime: FunctionRuntime.JS_2_0,
      code: FunctionCode.fromFile({ filePath: SPA_REWRITE_FUNCTION_PATH }),
    });
    const siteHeaders = createSiteHeadersPolicy(
      this,
      'SiteHeaders',
      resourceName(stage, EDGE_RESOURCES.siteHeaders),
      gatewayOrigin,
    );
    const apiHeaders = createApiHeadersPolicy(
      this,
      'ApiHeaders',
      resourceName(stage, EDGE_RESOURCES.apiHeaders),
    );
    const openApiHeaders = createOpenApiHeadersPolicy(
      this,
      'OpenApiHeaders',
      resourceName(stage, EDGE_RESOURCES.openapiHeaders),
      gatewayOrigin,
    );
    const siteOrigin = S3BucketOrigin.withOriginAccessControl(this.bucket);
    const domain = customDomain === undefined ? undefined : this.createSiteDomain(customDomain);

    this.distribution = new Distribution(this, 'Distribution', {
      comment: resourceName(stage),
      defaultRootObject: 'index.html',
      priceClass: PriceClass.PRICE_CLASS_ALL,
      httpVersion: HttpVersion.HTTP2_AND_3,
      ...(domain === undefined
        ? {}
        : {
            domainNames: [...domain.names],
            certificate: domain.certificate,
            minimumProtocolVersion: SecurityPolicyProtocol.TLS_V1_2_2021,
          }),
      defaultBehavior: {
        origin: siteOrigin,
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
        cachePolicy: CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: siteHeaders,
        functionAssociations: [{ function: spaRewrite, eventType: FunctionEventType.VIEWER_REQUEST }],
      },
      additionalBehaviors: {
        [API_PATH_PATTERN]: createApiBehavior(this, {
          stage,
          apiDomainName,
          responseHeadersPolicy: apiHeaders,
        }),
        [OPENAPI_PATH_PATTERN]: {
          origin: siteOrigin,
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy: openApiHeaders,
        },
      },
    });

    if (domain !== undefined) addAliasRecords(this, domain.zone, domain.names, this.distribution);

    const deployRole = Role.fromRoleName(this, 'DeployRole', DEPLOY_ROLE_NAME);
    // `aws s3 sync` sin `--delete`: listar el bucket, y leer y escribir sus objetos.
    deployRole.addToPrincipalPolicy(
      new PolicyStatement({ actions: ['s3:ListBucket'], resources: [this.bucket.bucketArn] }),
    );
    deployRole.addToPrincipalPolicy(
      new PolicyStatement({
        actions: ['s3:GetObject', 's3:PutObject'],
        resources: [this.bucket.arnForObjects('*')],
      }),
    );
    this.distribution.grantCreateInvalidation(deployRole);

    const siteHost = customDomain?.domainName ?? this.distribution.distributionDomainName;
    new CfnOutput(this, OUTPUTS.siteUrl, { value: `https://${siteHost}` });
    new CfnOutput(this, OUTPUTS.distributionId, { value: this.distribution.distributionId });
    new CfnOutput(this, OUTPUTS.siteBucketName, { value: this.bucket.bucketName });
  }

  // La tienda en la raíz y en `www.`, con un solo certificado.
  private createSiteDomain(customDomain: CustomDomain): SiteDomain {
    const zone = importHostedZone(this, customDomain);
    const wwwHost = hostName(customDomain, WWW_SUBDOMAIN);
    return {
      zone,
      names: [customDomain.domainName, wwwHost],
      certificate: createDnsCertificate(this, 'SiteCertificate', zone, customDomain.domainName, [wwwHost]),
    };
  }
}
