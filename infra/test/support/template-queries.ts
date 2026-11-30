import type { Template } from 'aws-cdk-lib/assertions';

// `Template` devuelve `any`: aquí todo se estrecha desde `unknown` para que las pruebas queden tipadas.
export interface TemplateResource {
  logicalId: string;
  type: string;
  properties: Readonly<Record<string, unknown>>;
  dependsOn: readonly string[];
  deletionPolicy?: string;
  updateReplacePolicy?: string;
}

export interface IamStatement {
  /** Id lógico de la política; en las políticas en línea de un rol, el id lógico del rol. */
  policyLogicalId: string;
  roles: readonly unknown[];
  effect: string;
  actions: readonly string[];
  resources: readonly unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

// CloudFormation acepta un valor suelto o una lista en `DependsOn`, `Action`, `Resource` y `Statement`.
function asList(value: unknown): unknown[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? (value as unknown[]) : [value];
}

function asStrings(value: unknown): string[] {
  return asList(value).filter((item): item is string => typeof item === 'string');
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function resourcesOfType(template: Template, type: string): TemplateResource[] {
  const found: unknown = template.findResources(type);
  return Object.entries(asRecord(found)).map(([logicalId, raw]) => {
    const resource = asRecord(raw);
    const result: TemplateResource = {
      logicalId,
      type,
      properties: asRecord(resource.Properties),
      dependsOn: asStrings(resource.DependsOn),
    };
    const deletionPolicy = optionalString(resource.DeletionPolicy);
    const updateReplacePolicy = optionalString(resource.UpdateReplacePolicy);
    if (deletionPolicy !== undefined) result.deletionPolicy = deletionPolicy;
    if (updateReplacePolicy !== undefined) result.updateReplacePolicy = updateReplacePolicy;
    return result;
  });
}

function statementsOf(policyDocument: unknown): Record<string, unknown>[] {
  return asList(asRecord(policyDocument).Statement).map(asRecord);
}

function toIamStatements(
  policyLogicalId: string,
  roles: readonly unknown[],
  policyDocument: unknown,
): IamStatement[] {
  return statementsOf(policyDocument).map((statement) => ({
    policyLogicalId,
    roles,
    effect: optionalString(statement.Effect) ?? '',
    actions: asStrings(statement.Action),
    resources: asList(statement.Resource),
  }));
}

/** Sentencias de las políticas (`AWS::IAM::Policy`) y de las políticas en línea de los roles. */
export function iamStatements(template: Template): IamStatement[] {
  const fromPolicies = resourcesOfType(template, 'AWS::IAM::Policy').flatMap((policy) =>
    toIamStatements(policy.logicalId, asList(policy.properties.Roles), policy.properties.PolicyDocument),
  );
  const fromRoles = resourcesOfType(template, 'AWS::IAM::Role').flatMap((role) =>
    asList(role.properties.Policies).flatMap((inline) =>
      toIamStatements(role.logicalId, [{ Ref: role.logicalId }], asRecord(inline).PolicyDocument),
    ),
  );
  return [...fromPolicies, ...fromRoles];
}
