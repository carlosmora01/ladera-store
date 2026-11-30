import { Stack } from 'aws-cdk-lib';
import { CfnStage, HttpApi, HttpMethod, HttpStage, type HttpRoute } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

import { resourceName, type Stage } from '../config/names.js';
import { SENSITIVE_ROUTES, type StageSettings } from '../config/stage-settings.js';

export interface PublicHttpApiProps {
  readonly stage: Stage;
  readonly settings: StageSettings;
  readonly handler: IFunction;
}

const DEFAULT_STAGE_NAME = '$default';
const PROXY_PATH = '/api/{proxy+}';

/** Separa `POST /ruta` en método y ruta. */
function parseRoute(route: string): { method: HttpMethod; path: string } {
  const [name = '', path = ''] = route.split(' ');
  return { method: HttpMethod[name as keyof typeof HttpMethod], path };
}

/** API HTTP sin CORS, con límites por etapa y por ruta. */
export class PublicHttpApi extends Construct {
  readonly httpApi: HttpApi;
  readonly defaultStage: HttpStage;
  /** `<apiId>.execute-api.<región>.<sufijo>`, el origen de CloudFront. */
  readonly domainName: string;

  constructor(scope: Construct, id: string, props: PublicHttpApiProps) {
    super(scope, id);
    const { stage, settings, handler } = props;

    this.httpApi = new HttpApi(this, 'HttpApi', { apiName: resourceName(stage), createDefaultStage: false });

    const integration = new HttpLambdaIntegration('LambdaIntegration', handler);
    this.httpApi.addRoutes({ path: PROXY_PATH, methods: [HttpMethod.ANY], integration });
    const sensitiveRoutes = SENSITIVE_ROUTES.flatMap((route) => {
      const { method, path } = parseRoute(route);
      return this.httpApi.addRoutes({ path, methods: [method], integration });
    });

    this.defaultStage = new HttpStage(this, 'DefaultStage', {
      httpApi: this.httpApi,
      stageName: DEFAULT_STAGE_NAME,
      autoDeploy: true,
      throttle: settings.apiThrottle,
    });
    this.limitSensitiveRoutes(settings, sensitiveRoutes);

    const stack = Stack.of(this);
    this.domainName = `${this.httpApi.apiId}.execute-api.${stack.region}.${stack.urlSuffix}`;
  }

  // `HttpStage` no expone límites por ruta: se fijan en el recurso de CloudFormation.
  private limitSensitiveRoutes(settings: StageSettings, routes: HttpRoute[]): void {
    const { rateLimit, burstLimit } = settings.sensitiveRouteThrottle;
    const limits = { ThrottlingRateLimit: rateLimit, ThrottlingBurstLimit: burstLimit };
    const cfnStage = this.defaultStage.node.defaultChild as CfnStage;
    cfnStage.routeSettings = Object.fromEntries(SENSITIVE_ROUTES.map((route) => [route, limits]));
    // CloudFormation exige que las rutas existan antes que la etapa.
    this.defaultStage.node.addDependency(...routes);
  }
}
