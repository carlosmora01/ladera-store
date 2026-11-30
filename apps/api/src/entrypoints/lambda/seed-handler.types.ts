import type { Container } from '../../composition/container.types.js';

/** Lo que manda el Provider de recursos personalizados de CDK; él responde a CloudFormation. */
export type SeedEvent =
  | { readonly RequestType: 'Create' }
  | { readonly RequestType: 'Update' | 'Delete'; readonly PhysicalResourceId: string };

export interface SeedResult {
  readonly PhysicalResourceId: string;
  readonly Data: { readonly created: number };
}

export type SeedHandler = (event: SeedEvent) => Promise<SeedResult>;

export interface SeedHandlerOptions {
  readonly container?: () => Promise<Container>;
}
