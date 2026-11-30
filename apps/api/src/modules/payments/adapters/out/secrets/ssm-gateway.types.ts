export interface SsmParameterNames {
  readonly privateKeyParam: string;
  readonly integritySecretParam: string;
  readonly eventsSecretParam: string;
}

export interface Values {
  readonly privateKey: string;
  readonly integritySecret: string;
  readonly eventsSecret: string;
}
