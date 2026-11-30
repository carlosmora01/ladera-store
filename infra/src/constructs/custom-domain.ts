import { Certificate, CertificateValidation } from 'aws-cdk-lib/aws-certificatemanager';
import type { IDistribution } from 'aws-cdk-lib/aws-cloudfront';
import { AaaaRecord, ARecord, HostedZone, RecordTarget, type IHostedZone } from 'aws-cdk-lib/aws-route53';
import { CloudFrontTarget } from 'aws-cdk-lib/aws-route53-targets';
import type { Construct } from 'constructs';

import type { CustomDomain } from '../config/deploy-config.js';

/** `<subdominio>.<dominio>`. */
export function hostName(domain: CustomDomain, subdomain: string): string {
  return `${subdomain}.${domain.domainName}`;
}

/** La zona ya existe en la cuenta: se importa por id y nombre, sin búsquedas. */
export function importHostedZone(scope: Construct, domain: CustomDomain): IHostedZone {
  return HostedZone.fromHostedZoneAttributes(scope, 'Zone', {
    hostedZoneId: domain.hostedZoneId,
    zoneName: domain.domainName,
  });
}

/** Certificado de ACM validado por DNS en la zona. */
export function createDnsCertificate(
  scope: Construct,
  id: string,
  zone: IHostedZone,
  domainName: string,
  alternativeNames?: readonly string[],
): Certificate {
  return new Certificate(scope, id, {
    domainName,
    subjectAlternativeNames: alternativeNames === undefined ? undefined : [...alternativeNames],
    validation: CertificateValidation.fromDns(zone),
  });
}

/** Registros alias `A` y `AAAA` de cada nombre hacia la distribución. */
export function addAliasRecords(
  scope: Construct,
  zone: IHostedZone,
  names: readonly string[],
  distribution: IDistribution,
): void {
  const target = RecordTarget.fromAlias(new CloudFrontTarget(distribution));
  names.forEach((recordName, index) => {
    new ARecord(scope, `AliasA${String(index)}`, { zone, recordName, target });
    new AaaaRecord(scope, `AliasAaaa${String(index)}`, { zone, recordName, target });
  });
}
