# Infraestructura de Ladera Store: diseño

Estado: borrador para revisión · 29 de noviembre de 2026

## Intención

Este documento describe la infraestructura en AWS que sostiene la tienda: dónde corre el API, cómo llega la
SPA al navegador, cómo se despliega sin llaves de larga vida y qué tiene que hacer Carlos a mano una sola
vez. Parte de `docs/specs/backend-design.md` («Ejecución en AWS», «Seguridad», «Modelo de datos»,
«Observabilidad»): lo que ese documento ya decidió aquí se concreta, no se reabre.

La infraestructura tiene que hacer bien cuatro cosas:

1. **Un solo origen.** SPA y API bajo la misma CloudFront, con cabeceras de seguridad, sin CORS, y sin que
   el API se pueda usar saltándose CloudFront.
2. **Nada sensible en el repo.** Las llaves de la pasarela, la cabecera secreta de origen y la URL de la
   pasarela (que contiene el nombre prohibido) solo existen en SSM o en la configuración de GitHub.
3. **Desplegar sin llaves y sin sorpresas.** GitHub Actions con OIDC, `cdk deploy`, publicación de la SPA y
   una prueba de humo que detecta los errores típicos de esta arquitectura.
4. **Avisar cuando algo se queda colgado**, con alarmas que no puedan quedarse ciegas en silencio.

## Metas

- CDK en TypeScript en el workspace `infra/`, probado con Jest y aserciones sobre las plantillas
  sintetizadas, sin depender de los paquetes reales del API.
- Cuatro pilas: `bootstrap` (una por cuenta) y `data`, `api` y `web` (una de cada por etapa).
- Código consciente de la etapa (`dev`, `prod`). Se despliega solo `dev`; `prod` queda listo en el código.
- `cdk synth` en el CI de cada PR; despliegue desde GitHub Actions con OIDC.
- Un runbook con los pasos manuales exactos.
- Costo mensual por debajo de US$2, con un presupuesto de US$5 que avisa por correo.

## No metas

- WAF: queda fuera por costo; los límites de tasa van en API Gateway, como dice el diseño del backend.
- VPC, multirregión, X-Ray y registros de acceso de CloudFront.
- Desplegar `prod`: queda listo en el código, sin desplegar.
- Registrar el webhook en la pasarela (ver «La pasarela: sin webhook registrado»).

## Anti-metas

Cosas que harían fracasar la infraestructura aunque «despliegue»:

- Respuestas de error de CloudFront que conviertan cualquier 403/404 en `index.html`: el arreglo clásico de
  una SPA que convierte un `404 PRODUCT_NOT_FOUND` del API en una página HTML con estado 200.
- Un API que conteste a quien lo llame directamente, sin pasar por las cabeceras ni los límites de CloudFront.
- Llaves de AWS de larga vida en GitHub, o un rol de despliegue que cualquier rama, PR o fork pueda asumir.
- El nombre de la empresa en el repo o en los logs públicos de Actions.
- Una alarma que se quede en «OK» porque no le llegan datos.
- Depender de concurrencia reservada o de más de 512 MB de memoria.

## Restricciones

- Región `us-east-1`. Una cuenta miembro nueva de la organización de AWS de Carlos, solo para la tienda.
- Cuenta nueva: la cuota de ejecuciones concurrentes de Lambda puede ser de 10, no admite concurrencia
  reservada y la memoria por función se mantiene en 512 MB o menos.
- La cuenta de comercio del sandbox de la pasarela es compartida por mucha gente: no se cambia nada en su
  panel, solo se leen sus llaves.
- CloudFormation no crea parámetros `SecureString`, y en CloudFront tampoco resuelve referencias
  `ssm-secure`.
- El repositorio es público, y los logs de GitHub Actions de un repositorio público también lo son.
- Node 24, TypeScript 6.0.3, Jest, versiones exactas, las mismas convenciones del monorepo (ESM, ESLint
  estricto, máximo 300 líneas por archivo, sin carpetas `utils`, `helpers` ni `common`).

## Enfoques considerados

### Cómo recibe CloudFront la cabecera secreta de origen

| Enfoque | A favor | En contra |
|---|---|---|
| **Parámetro SSM `String`, leído como parámetro de CloudFormation de tipo `AWS::SSM::Parameter::Value<String>`** (elegido) | Gratis; CloudFormation lo vuelve a leer en cada despliegue; el valor no está en el repo ni en la plantilla | No va cifrado con KMS, pero CloudFront lo guarda en claro en su configuración de todos modos; se crea a mano |
| `SecureString` con `{{resolve:ssm-secure:…}}` | Cifrado | CloudFormation no admite `ssm-secure` en CloudFront: no funciona |
| Secreto de Secrets Manager generado por CDK | Sin paso manual; rotación posible | US$0,40 al mes; el backend ya eligió SSM y lee por nombre de parámetro |

### Enlaces profundos de la SPA (`/cafes/geisha-narino`)

| Enfoque | A favor | En contra |
|---|---|---|
| Respuestas de error de la distribución (403/404 → `/index.html`) | Una línea | Aplican a toda la distribución, incluido `/api/*`: rompen los errores del API |
| **Función de CloudFront en `viewer-request`, solo en el comportamiento por defecto** (elegido) | Reescribe a `/index.html` lo que no tiene extensión; `/api/*` no la ve; un archivo que falta sigue siendo un error | Las rutas de la SPA no pueden terminar en un segmento con punto |
| Lambda@Edge | Más flexible | Más cara, más lenta de desplegar y de borrar |

### Publicar la SPA

| Enfoque | A favor | En contra |
|---|---|---|
| `BucketDeployment` de CDK | Todo dentro de `cdk deploy` | Otra Lambda (con capa de AWS CLI) contra una cuota baja; la síntesis exigiría la SPA construida, también en el CI |
| **`aws s3 sync` en el flujo de despliegue** (elegido) | `Cache-Control` distinto por carpeta; la síntesis no depende de la SPA | Unos pasos más en el YAML |

### Permisos del rol de despliegue sobre el bucket y la distribución

| Enfoque | A favor | En contra |
|---|---|---|
| Comodines en la pila `bootstrap` (`ladera-store-*`) | La pila web no conoce el rol | Comodines; el bucket necesitaría nombre fijo |
| **La pila web le concede al rol exactamente su bucket y su distribución** (elegido) | ARNs exactos, sin comodines | La pila web exige que el rol exista; siempre existe, porque `bootstrap` se despliega antes |

### Cuándo se despliega

| Enfoque | A favor | En contra |
|---|---|---|
| En cada push a `main` | Simple | Puede desplegar algo que el CI todavía no aprobó |
| **Cuando el CI de `main` termina en verde (`workflow_run`), si la variable `AUTO_DEPLOY` es `true`, y a mano (`workflow_dispatch`)** (elegido) | Nunca despliega algo rojo; mientras las tres ramas no estén fusionadas no hay despliegues fallidos | Un interruptor más |

## Arquitectura

```
                      ┌──────────── CloudFront ladera-store-<etapa> ─────────────────┐
 Navegador ──HTTPS──▶ │ cabeceras de seguridad (políticas de respuesta)              │
     │                │  /*      función viewer-request (enlaces profundos) ───────▶ │ S3 privado (OAC)
     │                │  /api/*  sin caché, + x-origin-verify ─────────────────────▶ │ API HTTP (API Gateway v2)
     │                └──────────────────────────────────────────────────────────────┘   límites de tasa
     │                                                                                     │
     │  tokenizar tarjeta, tokens de aceptación                                            ▼
     └────────────────────────────────▶ la pasarela (sandbox) ◀── cobrar, consultar ── Lambda api ──▶ DynamoDB
                                                    ▲                                     │        ladera-store-<etapa>
                                                    │                                     └──▶ SSM (llaves)
 EventBridge Scheduler ── cada 5 min ──▶ Lambda reconcile ─┘── DynamoDB; métricas EMF ──▶ alarmas ──▶ SNS (correo)
 CloudFormation (al desplegar) ──▶ Provider ──▶ Lambda seed ──▶ DynamoDB (crea lo que falte)
 GitHub Actions ── OIDC ──▶ rol ladera-store-github-deploy ──▶ roles de CDK (cdk deploy) · s3 sync · invalidación
```

### Pilas

| Pila | Cuándo se despliega | Qué tiene |
|---|---|---|
| `ladera-store-bootstrap` | Una vez por cuenta, desde la máquina de Carlos | Proveedor OIDC de GitHub, rol de despliegue, presupuesto |
| `ladera-store-<etapa>-data` | En cada despliegue de la etapa | La tabla |
| `ladera-store-<etapa>-api` | En cada despliegue de la etapa | Tres funciones, siembra, programador, API HTTP, alarmas y su tema SNS |
| `ladera-store-<etapa>-web` | En cada despliegue de la etapa | Bucket, OAC, función de CloudFront, políticas de cabeceras, distribución y el permiso del rol de despliegue |

Dependencias: `api` usa la tabla de `data`; `web` usa el dominio del API HTTP de `api`. CDK deduce el orden
de despliegue, y la bandera `@aws-cdk/core:defaultCrossStackReferences: weak` de `cdk.json` hace que cada
valor se lea con `Fn::GetStackOutput` (sin _exports_ de CloudFormation). La tabla vive en su propia pila (y
se retiene al borrarla) para poder destruir y recrear el API sin tocar los datos.

La variable `DEPLOY_TARGET` decide qué sintetiza la aplicación de CDK: `bootstrap` produce solo la pila
`bootstrap`; `dev` o `prod`, solo las tres pilas de esa etapa. Así `cdk deploy --all` nunca despliega más
de lo que se pidió, y la pila `bootstrap` no necesita los paquetes del API ni la URL de la pasarela.

### El workspace

```
infra/
  bin/
    ladera-store.ts            la aplicación de CDK: lee la configuración y arma las pilas
    smoke.ts                   la prueba de humo (CLI)
  src/
    config/                    names.ts · stage-settings.ts · deploy-config.ts · lambda-assets.ts
    stacks/                    bootstrap.stack.ts · data.stack.ts · api.stack.ts · web.stack.ts
    constructs/                api-functions.construct.ts · function-environment.ts
                               public-http-api.construct.ts · operations-alarms.construct.ts
    edge/                      content-security-policy.ts · spa-rewrite.function.js · spa-rewrite.ts
    ops/                       smoke-checks.ts
    app.ts                     buildLaderaStoreApp: qué pilas existen para cada DEPLOY_TARGET
  test/
    fixtures/lambda-assets/    api/ · reconcile/ · seed/  (index.mjs de mentira para sintetizar)
    support/                   test-app.ts (configuración de prueba, App con el contexto de cdk.json)
  cdk.json · jest.config.js · tsconfig.json · package.json
```

### Nombres

| Qué | Nombre |
|---|---|
| Pilas | `ladera-store-bootstrap`, `ladera-store-<etapa>-data`, `ladera-store-<etapa>-api`, `ladera-store-<etapa>-web` |
| Tabla | `ladera-store-<etapa>` (el mismo que usa `ops:reset-demo` por defecto) |
| Funciones | `ladera-store-<etapa>-api`, `ladera-store-<etapa>-reconcile`, `ladera-store-<etapa>-seed` |
| Grupos de logs | `/aws/lambda/<nombre de la función>` |
| API HTTP | `ladera-store-<etapa>` |
| Programación | `ladera-store-<etapa>-reconcile` |
| Tema SNS | `ladera-store-<etapa>-alarms` |
| Alarmas | `ladera-store-<etapa>-<alarma>` (ver «Observabilidad y alarmas») |
| Función de CloudFront | `ladera-store-<etapa>-spa-rewrite` |
| Políticas de cabeceras | `ladera-store-<etapa>-site-headers`, `ladera-store-<etapa>-api-headers` |
| Parámetros SSM | `/ladera-store/<etapa>/payment-gateway/private-key`, `…/integrity-secret`, `…/events-secret` (los tres `SecureString`) y `/ladera-store/<etapa>/origin-verify-secret` (`String`) |
| Rol de despliegue | `ladera-store-github-deploy` |
| Presupuesto | `ladera-store-monthly` |
| Salidas | `TableName` (data); `ApiEndpoint`, `ApiFunctionName`, `ReconcileFunctionName`, `AlarmTopicArn` y, con dominio, `PublicApiUrl` (api); `SiteUrl`, `DistributionId`, `SiteBucketName` (web); `DeployRoleArn` (bootstrap) |

Las salidas se declaran directamente en la pila (no dentro de un _construct_) para que su clave en
`cdk-outputs.json` sea exactamente la de la tabla.

### Configuración de despliegue

Todo lo que cambia entre cuentas o no puede estar en el repo llega por variables de entorno al sintetizar.
`loadDeployConfig` las valida y, si falta o sobra algo, falla nombrando las variables, nunca sus valores.

| Variable | Para | Obligatoria | Valor |
|---|---|---|---|
| `DEPLOY_TARGET` | todo | sí | `bootstrap`, `dev` o `prod` |
| `AWS_ACCOUNT_ID` | todo | sí | 12 dígitos. Fija `env.account` de cada pila |
| `ALERT_EMAIL` | todo | sí | Correo de las alarmas y del presupuesto |
| `GITHUB_REPOSITORY` | `bootstrap` | sí | `<dueño>/<repo>`, exacto. En Actions ya existe |
| `GITHUB_OIDC_SUBJECT_PREFIX` | `bootstrap` | no (`repo:<GITHUB_REPOSITORY>`) | Prefijo del `sub` del token OIDC: `repo:<dueño>/<repo>`, o con ids si el repositorio usa sujetos inmutables (`repo:<dueño>@<id>/<repo>@<id>`) |
| `DEPLOY_ENVIRONMENTS` | `bootstrap` | no (`dev`) | Entornos de GitHub que pueden desplegar, separados por comas |
| `MONTHLY_BUDGET_USD` | `bootstrap` | no (`5`) | Límite del presupuesto |
| `PAYMENT_GATEWAY_BASE_URL` | etapa | sí | URL base del API de la pasarela (`https`, con su `/v1`). Va a la función y su origen, a la CSP |
| `PAYMENT_GATEWAY_PUBLIC_KEY` | etapa | sí | Llave pública de la pasarela, sin espacios y de hasta 256 caracteres. No es un secreto: va a las tres funciones, que piden los términos de aceptación. Nunca se imprime en un error |
| `LAMBDA_ASSETS_DIR` | etapa | no (`../apps/api/dist`) | Carpeta con `api/`, `reconcile/` y `seed/`, cada una con `index.mjs`. Relativa a `infra/`. Las pruebas y el CI usan `test/fixtures/lambda-assets` |
| `DOMAIN_NAME` | etapa | no | Dominio raíz en minúsculas, sin esquema, punto final ni prefijo `www.` (`ladera-store.online`). Sin él no hay dominios propios |
| `HOSTED_ZONE_ID` | etapa | con `DOMAIN_NAME` | Id de la zona pública (`Z…`). Van las dos o ninguna |

Fijar `env.account` no es un detalle: el CLI de CDK se niega a desplegar si las credenciales son de otra
cuenta, así que un `cdk deploy` con el perfil de la cuenta de administración de la organización falla en
vez de crear la tienda allí. La región es siempre `us-east-1` (constante, no configuración).

### Ajustes por etapa (`stage-settings.ts`)

| Ajuste | `dev` | `prod` |
|---|---|---|
| Retención de logs | 14 días | 30 días |
| Protección de borrado de la tabla | no | sí |
| Protección de terminación de las pilas | no | sí |
| Límite del API, todas las rutas | 10 peticiones/s, ráfaga 20 | igual |
| Límite de `POST /api/v1/transactions` y `POST /api/v1/transactions/lookup` | 2 peticiones/s, ráfaga 5 | igual |

## Pila `bootstrap`

Se despliega una vez, desde la máquina de Carlos con su perfil de SSO, después de `cdk bootstrap`.

- **Proveedor OIDC** (`AWS::IAM::OIDCProvider`, con `OidcProviderNative`): URL
  `https://token.actions.githubusercontent.com`, audiencia `sts.amazonaws.com`, sin huellas (IAM confía en
  la autoridad de certificación de GitHub).
- **Rol `ladera-store-github-deploy`**, sesión máxima de 1 hora. Confianza: `sts:AssumeRoleWithWebIdentity`
  desde ese proveedor con `aud = sts.amazonaws.com` y `sub` exactamente
  `<GITHUB_OIDC_SUBJECT_PREFIX>:environment:<entorno>` para cada entorno de `DEPLOY_ENVIRONMENTS` (el prefijo
  por defecto es `repo:<GITHUB_REPOSITORY>`; con sujetos inmutables lleva los ids del dueño y del repo). Sin
  comodines: ni otra rama, ni un PR, ni un fork obtienen ese `sub`, porque el entorno `dev` de GitHub solo
  admite despliegues desde `main`.
- **Permisos del rol**: `sts:AssumeRole` y `sts:TagSession` sobre los tres roles que crea `cdk bootstrap`
  (`cdk-hnb659fds-deploy-role-…`, `cdk-hnb659fds-file-publishing-role-…`, `cdk-hnb659fds-lookup-role-…`,
  con la cuenta y la región). Nada más aquí: el bucket y la distribución se los concede la pila web.
- **Presupuesto** `ladera-store-monthly`: costo mensual de US$5 (`MONTHLY_BUDGET_USD`), aviso por correo a
  `ALERT_EMAIL` al 80 % del gasto real y al 100 % del pronosticado.
- **Salida** `DeployRoleArn`, que Carlos copia al secreto `AWS_DEPLOY_ROLE_ARN` de GitHub.

## Pila de datos

Tabla `ladera-store-<etapa>` (`AWS::DynamoDB::Table`), exactamente la del diseño del backend:

- Llaves `PK` (partición) y `SK` (orden), de tipo texto.
- Bajo demanda (`PAY_PER_REQUEST`).
- Recuperación a un punto en el tiempo (`pointInTimeRecoverySpecification.pointInTimeRecoveryEnabled`).
- TTL sobre `expiresAt`.
- Índice disperso `GSI1` con `GSI1PK` y `GSI1SK` (texto) y proyección `ALL`.
- `DeletionPolicy` y `UpdateReplacePolicy` en `Retain`; protección de borrado solo en `prod`.
- Cifrado con la llave propia de AWS (sin costo).
- Salida `TableName`.

## Pila del API

### Funciones

| | `api` | `reconcile` | `seed` |
|---|---|---|---|
| Código | `<LAMBDA_ASSETS_DIR>/api` | `<LAMBDA_ASSETS_DIR>/reconcile` | `<LAMBDA_ASSETS_DIR>/seed` |
| Handler | `index.handler` | `index.handler` | `index.handler` |
| Runtime y arquitectura | `nodejs24.x`, `arm64` | igual | igual |
| Memoria | 512 MB | 512 MB | 512 MB |
| Tiempo límite | 25 s | 4 min | 1 min |
| La invoca | El API HTTP | EventBridge Scheduler cada 5 minutos | El Provider de CDK, al desplegar |
| Reintentos asíncronos | — | 0 | — |

Por qué esos tiempos:

- `api`, 25 s: arranque en frío (meta de 1,5 s), lecturas y escrituras de DynamoDB (3 s cada una como
  máximo, y un pago hace varias alrededor del cobro), el cobro (hasta 15 s, el tiempo límite de la pasarela en
  el backend) y la resolución. Queda por debajo de los 30 s del API HTTP y de CloudFront.
- `reconcile`, 4 min: hasta 10 transacciones por ronda; si la pasarela no responde, 10 × 15 s son 150 s. Es
  menos que los 4 minutos y que el intervalo de 5 minutos, así que dos rondas no se pisan.
- `seed`, 1 min: seis escrituras.

Ninguna tiene concurrencia reservada. Cada una tiene su grupo de logs explícito, con la retención de la
etapa y borrado junto con la pila. Formato de logs: el predeterminado (texto); ver «Contratos».

### Variables de entorno (`function-environment.ts`)

| Variable | `api` | `reconcile` y `seed` |
|---|---|---|
| `STAGE` | `<etapa>` | igual |
| `ADAPTERS` | `aws` | igual |
| `TABLE_NAME` | nombre de la tabla | igual |
| `PAYMENT_GATEWAY_MODE` | `live` | igual |
| `PAYMENT_GATEWAY_BASE_URL` | de la configuración | igual |
| `PAYMENT_GATEWAY_PUBLIC_KEY` | de la configuración | igual |
| `PAYMENT_GATEWAY_ENVIRONMENT` | `test` (siempre sandbox, también en `prod`) | igual |
| `PAYMENT_GATEWAY_SECRETS_SOURCE` | `ssm` | igual |
| `PAYMENT_GATEWAY_PRIVATE_KEY_PARAM` | `/ladera-store/<etapa>/payment-gateway/private-key` | igual |
| `PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM` | `/ladera-store/<etapa>/payment-gateway/integrity-secret` | igual |
| `PAYMENT_GATEWAY_EVENTS_SECRET_PARAM` | `/ladera-store/<etapa>/payment-gateway/events-secret` | igual |
| `ORIGIN_VERIFY_SECRET_PARAM` | `/ladera-store/<etapa>/origin-verify-secret` | — |
| `NODE_OPTIONS` | `--enable-source-maps` | igual |

- `AWS_REGION` no se fija: Lambda la pone (es reservada y CDK falla si se intenta).
- Las variables llevan **nombres** de parámetros, nunca valores secretos.
- `seed` recibe la misma configuración que `reconcile` para que `loadAppConfig` del backend la acepte sin
  casos especiales, pero no tiene permiso sobre SSM: nunca usa la pasarela.
- `--enable-source-maps` da trazas legibles. Si el arranque en frío pasa de 1,5 s, es lo primero que se
  quita.

### Permisos

| Rol | DynamoDB | SSM (`GetParameter`, `GetParameters`) |
|---|---|---|
| `api` | `BatchGetItem`, `ConditionCheckItem`, `GetItem`, `PutItem`, `Query`, `UpdateItem` sobre la tabla y `index/GSI1` | Los cuatro parámetros de la etapa |
| `reconcile` | Las mismas, sobre la tabla y `index/GSI1` | Los tres de la pasarela |
| `seed` | `BatchGetItem`, `GetItem`, `PutItem`, `Query` sobre la tabla | Ninguno |

- Nadie tiene `Scan`, `DeleteItem` ni `dynamodb:*`. Recorrer o borrar la tabla es cosa del comando de
  reinicio, que corre con las credenciales de Carlos.
- Los `SecureString` usan la llave administrada `alias/aws/ssm`: su política ya permite descifrar a quien
  lee el parámetro por SSM, así que no hace falta `kms:Decrypt` ni pagar una llave propia.
- Logs: la política administrada de ejecución básica de Lambda.
- Las acciones y los ARNs se escriben explícitos (no con los `grant…` de CDK) para que las pruebas fijen la
  lista exacta.

### Siembra

Un recurso personalizado `Custom::CatalogSeed` servido por el Provider de CDK (`custom-resources`), que
invoca `seed`. El backend responde `{ PhysicalResourceId, Data: { created } }` y el Provider habla con
CloudFormation.

- **Create**: siembra los seis cafés (crea si no existe).
- **Update**: ocurre cuando cambia la propiedad `BundleFingerprint` (la huella de la carpeta del paquete
  `seed`, con `FileSystem.fingerprint`). Vuelve a sembrar, y como la siembra solo crea lo que falta, un café
  nuevo en el catálogo semilla aparece sin tocar el stock de los demás.
- **Delete**: no hace nada; la tabla se retiene.
- Propiedades: `TableName` y `BundleFingerprint`. Si la siembra falla, la pila vuelve atrás.

### Barrido programado

`AWS::Scheduler::Schedule` `ladera-store-<etapa>-reconcile`: `rate(5 minutes)`, ventana flexible apagada,
destino la función `reconcile`, 0 reintentos en el programador y 0 reintentos asíncronos en la función. La
siguiente ronda es el reintento.

### API HTTP

- `HttpApi` `ladera-store-<etapa>`, sin CORS (mismo origen) y sin etapa por defecto automática: la etapa
  `$default` se crea aparte (`HttpStage`, `autoDeploy`) para poder fijarle límites.
- Rutas, todas a la misma integración Lambda (formato de carga 2.0):
  - `ANY /api/{proxy+}`: todo el API.
  - `POST /api/v1/transactions` y `POST /api/v1/transactions/lookup`: existen solo para tener su propio
    límite. API Gateway elige la ruta más específica.
- Límites: los de «Ajustes por etapa». Los de las dos rutas van en `RouteSettings` de la etapa, que exige
  que las rutas existan antes (dependencia explícita de la etapa sobre esas rutas).
- El _endpoint_ `execute-api` queda activo porque CloudFront lo necesita como origen. Lo que impide usarlo
  directo es la cabecera secreta: sin ella el API responde `403`.
- Por qué esos límites: la cuota de concurrencia puede ser de 10. Con peticiones de 100 a 300 ms, 10 por
  segundo usan entre 1 y 3 ejecuciones a la vez; la ráfaga de 20 absorbe un pico corto. Si aun así Lambda
  limita, salta la alarma `api-throttles`. Pagar y consultar el pedido son las rutas caras y las que alguien
  intentaría abusar, por eso van más bajas.
- `domainName` (para CloudFront): `<apiId>.execute-api.us-east-1.amazonaws.com`.

## Pila web (el borde)

### Bucket

Privado: `BlockPublicAccess` total, cifrado S3, `BucketOwnerEnforced`, solo HTTPS (`enforceSSL`), sin
sitio web estático y sin versionado. Nombre generado por CDK. `RemovalPolicy.DESTROY` con borrado
automático de objetos: la SPA se reconstruye desde el repo. Solo CloudFront lo lee, con Origin Access
Control (`S3BucketOrigin.withOriginAccessControl`): la política del bucket permite `s3:GetObject` a
`cloudfront.amazonaws.com` con `AWS:SourceArn` igual a la distribución.

Contenido que publica el flujo de despliegue: la SPA (`apps/web/dist`) y el documento OpenAPI del backend
en `/openapi.json`.

### Distribución

| | Por defecto (`/*`) | `/api/*` |
|---|---|---|
| Origen | El bucket, con OAC | El API HTTP (`HttpOrigin`, solo HTTPS, TLS 1.2, 30 s de lectura) |
| Métodos | `GET`, `HEAD` | Todos |
| Protocolo del visitante | Redirigir a HTTPS | Solo HTTPS (redirigir un `POST` cambiaría su significado) |
| Caché | `CachingOptimized` (respeta el `Cache-Control` de cada objeto) | `CachingDisabled` |
| Petición al origen | — | `AllViewerExceptHostHeader`: pasa cabeceras (`Idempotency-Key`, `x-request-id`), cuerpo y consulta, y deja que el `Host` sea el de API Gateway |
| Cabeceras de respuesta | `site-headers` | `api-headers` |
| Función | `spa-rewrite` en `viewer-request` | Ninguna |
| Cabecera al origen | — | `x-origin-verify: <secreto>` |

Además: objeto raíz `index.html`, HTTP/2 y HTTP/3, IPv6, compresión, clase de precio `PriceClass_All` (los
evaluadores están en Colombia y la tarifa más barata no incluye las ubicaciones de Sudamérica; a este
volumen la diferencia de costo es de centavos) y **ninguna respuesta de error personalizada**.

**`/openapi.json`.** Un tercer comportamiento, solo para ese archivo: el mismo bucket con OAC, `GET` y
`HEAD`, `CachingOptimized`, sin función y con la política `openapi-headers`. Esa política lleva las
cabeceras de seguridad de la SPA y, además, CORS abierto (`Access-Control-Allow-Origin: *`, métodos `GET` y
`HEAD`, sin credenciales, y sustituye lo que mande el origen), para que un visor externo de Swagger UI pueda
leer el documento desde otro dominio. El comportamiento por defecto y `/api/*` no cambian.

### Enlaces profundos sin romper los 404 del API

`spa-rewrite.function.js` (runtime `cloudfront-js-2.0`) corre solo en el comportamiento por defecto:

- Si el último segmento de la ruta no tiene punto (`/`, `/cafes/geisha-narino`, `/pedido/LAD-7K2Q9DXM4P`,
  `/cafes/`), reescribe la URI a `/index.html`.
- Si lo tiene (`/assets/index-4f3a.js`, `/openapi.json`, `/favicon.svg`), la deja igual; si el archivo no
  existe, S3 responde `403` (OAC no da `ListBucket`), que es lo correcto para un archivo que falta.
- `/api/*` nunca llega a la función: su comportamiento va primero y no la tiene. Un `404` del API llega al
  navegador como JSON con su código.
- `/api` sin barra final cae en el comportamiento por defecto y muestra la SPA. Es aceptable: la SPA no la
  usa.

El código de la función es JavaScript plano en su propio archivo, así que se prueba en Node con `vm`, sin
desplegar nada.

### Cabeceras de seguridad

| Cabecera | `site-headers` | `api-headers` |
|---|---|---|
| `Strict-Transport-Security` | `max-age=63072000` (sin `includeSubDomains` ni `preload`: no obliga a HTTPS a los demás subdominios del dominio ni lo mete en la lista de precarga, que casi no se deshace) | igual |
| `Content-Security-Policy` | La de la SPA (abajo) | `default-src 'none'; frame-ancestors 'none'` |
| `X-Content-Type-Options` | `nosniff` | igual |
| `X-Frame-Options` | `DENY` | igual |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | igual |
| `X-XSS-Protection` | `0` (el filtro antiguo de los navegadores causa más problemas que los que evita) | igual |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | igual |
| `Cross-Origin-Opener-Policy` | `same-origin` | igual |
| `Cache-Control` | — (lo pone cada objeto al publicarlo) | `no-store` |

Todas con `override: true`. El API ya responde `Cache-Control: no-store`; la política lo repite para las
respuestas que no pasan por Nest (un `429` o un `503` del propio API Gateway).

### Content Security Policy de la SPA

`buildSiteContentSecurityPolicy(gatewayOrigin)`:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
connect-src 'self' <origen de la pasarela>; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; upgrade-insecure-requests
```

(en una sola línea). El navegador habla directo con la pasarela para tokenizar la tarjeta y pedir los
tokens de aceptación, así que su origen va en `connect-src`. Ese origen contiene el nombre prohibido:
sale de `PAYMENT_GATEWAY_BASE_URL` al sintetizar (`new URL(…).origin`), nunca está escrito en el repo. La
función rechaza un origen que no sea `https://host[:puerto]` en minúsculas.

Es estricta a propósito: nada en línea, nada de terceros. Lo que le pide al frontend está en «Contratos».
Si una dependencia de la SPA necesitara inyectar estilos, la única concesión aceptable es `'unsafe-inline'`
en `style-src`; nunca en `script-src`.

### Cabecera secreta de origen

- CloudFront agrega `x-origin-verify: <valor>` a toda petición hacia el API. El valor sale del parámetro
  `/ladera-store/<etapa>/origin-verify-secret` mediante un parámetro de CloudFormation de tipo
  `AWS::SSM::Parameter::Value<String>` (`StringParameter.valueForStringParameter`): CloudFormation lo lee en
  cada despliegue, y la plantilla y el repo solo tienen el nombre.
- Si un visitante manda su propia `x-origin-verify`, CloudFront la reemplaza por la configurada.
- El API (`OriginVerifyGuard`) lee el mismo parámetro por `ORIGIN_VERIFY_SECRET_PARAM` y responde `403` si
  la cabecera falta o no coincide.
- Rotarlo: `put-parameter --overwrite` con un valor nuevo, cambiar la configuración de la función `api` (así
  los contenedores nuevos lo leen) y volver a desplegar (paso 12 del runbook). Durante unos minutos las
  funciones calientes conservan el valor anterior y responden `403`; para una demo es aceptable, y no se
  planea rotarlo.

### Permiso del rol de despliegue

La pila web importa el rol `ladera-store-github-deploy` por nombre y le agrega una política con `s3:ListBucket`
sobre su bucket, `s3:GetObject` y `s3:PutObject` sobre sus objetos (sin borrar: el despliegue no usa
`--delete`) y `cloudfront:CreateInvalidation` sobre su distribución. Nada con comodines.

## Dominios propios

Carlos compró `ladera-store.online` y delegó su DNS a una zona pública de Route 53 en la cuenta de la
tienda. La zona se creó a mano, una sola vez: las pilas la importan por id y nombre
(`HostedZone.fromHostedZoneAttributes`, sin búsquedas) y nunca la crean ni la borran.

Con `DOMAIN_NAME` y `HOSTED_ZONE_ID` configuradas:

| Dirección | Qué sirve |
|---|---|
| `https://<dominio>` | La tienda (distribución de la pila web) |
| `https://www.<dominio>` | `301` a `https://<dominio>`, con la misma ruta y consulta |
| `https://api.<dominio>/api/v1/…` | El API, por una distribución de CloudFront propia en la pila del API |

Sin esas variables (CI, pruebas, otra cuenta) todo queda como antes, con los dominios de CloudFront. La
SPA sigue llamando a `/api/v1` en su mismo origen: no hay CORS y su CSP no cambia. `api.<dominio>` es la
dirección pública del API para quien lo pruebe directamente, para el OpenAPI y como URL de webhook
documentada (`https://api.<dominio>/api/v1/webhooks/payment-gateway`), que nunca se registra en el sandbox
compartido.

**Certificados.** ACM en `us-east-1` (la región que exige CloudFront y la de todas las pilas), validados
por DNS en la zona importada (`CertificateValidation.fromDns`): CDK crea los registros de validación y el
despliegue espera a que ACM emita el certificado. Uno en la pila web para `<dominio>` y `www.<dominio>`, y
otro en la pila del API para `api.<dominio>`. Las distribuciones exigen `TLSv1.2_2021`.

**Pila web.** La distribución agrega `domainNames: [<dominio>, www.<dominio>]` y su certificado. Registros
alias `A` y `AAAA` para los dos nombres. La redirección de `www` la hace la misma función
`spa-rewrite` del comportamiento por defecto (una función por evento): si el `Host` empieza por `www.`,
responde `301` con `location` sin ese prefijo, conservando la ruta y la consulta; si no, sigue como
antes. `/api/*` en `www.` no se redirige (la SPA nunca lo usa).

**Pila del API.** Una distribución nueva, solo cuando hay dominio:

| | Por defecto (`/*`) |
|---|---|
| Origen | El API HTTP, igual que `/api/*` de la pila web (`x-origin-verify` desde el mismo parámetro SSM) |
| Métodos, caché, petición al origen | Todos, `CachingDisabled`, `AllViewerExceptHostHeader` |
| Protocolo del visitante | Solo HTTPS |
| Cabeceras de respuesta | Una política propia `api-edge-headers` con los valores de `api-headers` (los nombres de política son únicos por cuenta) |
| Función | Ninguna |

Registros alias `A` y `AAAA` para `api.<dominio>`. Los límites del API HTTP aplican igual por las dos
distribuciones.

**Salidas.** `SiteUrl` pasa a `https://<dominio>` cuando hay dominio. La pila del API agrega
`PublicApiUrl` (`https://api.<dominio>`) solo cuando hay dominio. `ApiEndpoint` sigue siendo la URL directa
del API HTTP (la prueba de humo la usa para comprobar el `403`).

**Costos.** ACM es gratis; la segunda distribución entra en la capa gratuita; la zona cuesta USD 0,50 al
mes más las consultas.

## Observabilidad y alarmas

Todas las alarmas notifican al tema SNS `ladera-store-<etapa>-alarms` (al entrar en alarma y al volver a
OK). El tema tiene una suscripción por correo a `ALERT_EMAIL`, que Carlos confirma una vez desde el
correo. Periodo de 5 minutos en todas.

| Alarma | Métrica | Condición | Sin datos cuenta como |
|---|---|---|---|
| `pending-unresolved` | `PendingChecked − PendingSettled` (EMF, `LaderaStore`, dimensión `Stage`) | ≥ 1 en 6 de 7 periodos (35 min) | OK |
| `pending-lookup-alerts` | `PendingAlerts` (EMF) | ≥ 1 en un periodo | OK |
| `reconcile-heartbeat` | Cantidad de muestras de `PendingChecked` (EMF) | < 1 en 3 de 3 periodos (15 min) | **Alarma** |
| `paid-without-stock` | `PaidWithoutStock` (filtro de logs, espacio `LaderaStore/<etapa>`) | ≥ 1 en un periodo | OK |
| `api-5xx` | `5xx` del API HTTP | ≥ 5 en un periodo | OK |
| `api-throttles` | `Throttles` de la función `api` | ≥ 1 en un periodo | OK |

- **Pendientes de más de 30 minutos.** El barrido revisa cada 5 minutos las transacciones `PENDING` de más
  de 2 minutos. Si en seis de siete rondas revisó alguna que no pudo resolver, hay una pendiente desde hace
  unos 30 minutos; la séptima ronda evita que un dato de métrica que llega tarde haga oscilar la alarma. Con tráfico continuo de pagos lentos podría avisar sin que una sola tenga 30 minutos; en
  esta tienda eso también merece una mirada.
- **El latido.** Las dos alarmas de pendientes dependen de que lleguen las métricas EMF. Si el programador
  no invoca, si la función falla antes de escribirlas, o si CloudWatch no las extrae (formato o dimensiones
  distintos de lo acordado), `reconcile-heartbeat` entra en alarma a los 15 minutos. Así ninguna alarma
  puede quedarse en OK por falta de datos.
- **Pagado sin stock.** El backend registra `code: 'PAID_WITHOUT_STOCK'` cuando un `APPROVED` tardío no
  encuentra stock. Un filtro de métricas sobre los grupos de logs de `api` y de `reconcile` busca el término
  `"PAID_WITHOUT_STOCK"` (funciona aunque la línea no sea JSON puro) y cuenta 1 por evento.
- Las métricas básicas del API HTTP y de Lambda son gratuitas; cada alarma cuesta unos US$0,10 al mes.

## La pasarela: sin webhook registrado

La cuenta de comercio del sandbox es compartida: sus llaves y su configuración las usa mucha gente. Por eso
**no se registra la URL del webhook de la tienda en el panel de la pasarela**, ni se cambia ninguna otra
cosa allí. Solo se leen las llaves para guardarlas en SSM.

El backend no lo necesita para quedar en un estado correcto: confirma los pagos con la consulta al leer
(cuando la SPA pregunta por una transacción `PENDING`) y con el barrido programado cada 5 minutos. El
_endpoint_ `POST /api/v1/webhooks/payment-gateway` existe (lo cubre la ruta `ANY /api/{proxy+}`) y su
secreto de eventos se guarda en SSM, así que funcionaría si algún día se registra con una cuenta propia;
pero nada en la infraestructura depende de él. Consecuencia visible: sin nadie mirando, un pago se resuelve
en el siguiente barrido (como mucho unos 7 minutos después de crearse).

## Despliegue

### En el CI (`ci.yml`)

El CI de cada PR ya corre `typecheck`, `lint` y `test` en todos los workspaces, `infra` incluido. Se
agregan dos síntesis con configuración de ejemplo y los paquetes de mentira de `test/fixtures`:

- `DEPLOY_TARGET=bootstrap`, `AWS_ACCOUNT_ID=123456789012`, `ALERT_EMAIL=alerts@example.com`
  (`GITHUB_REPOSITORY` ya existe en Actions).
- `DEPLOY_TARGET=dev`, la misma cuenta y correo, `PAYMENT_GATEWAY_BASE_URL=https://api.payment-gateway.example/v1`,
  `PAYMENT_GATEWAY_PUBLIC_KEY=example-public-key` y `LAMBDA_ASSETS_DIR=test/fixtures/lambda-assets`.

La síntesis del CI no depende de que el backend haya terminado su empaquetado.

### Flujo `.github/workflows/deploy.yml`

- **Disparadores**: `workflow_run` del CI en `main` terminado en verde, solo si la variable de repositorio
  `AUTO_DEPLOY` es `true`; y `workflow_dispatch` con la etapa (`dev` por defecto, `prod` posible).
- **Job `deploy`**: `environment: <etapa>` (el `sub` del token OIDC lleva el entorno), permisos
  `id-token: write` y `contents: read`, concurrencia `deploy-<etapa>` sin cancelar el que está en curso,
  45 minutos como máximo (el primer despliegue con dominios crea dos certificados y una distribución
  nueva). Hace checkout del commit que aprobó el CI (`workflow_run.head_sha`).
- **Pasos**:
  1. Comprobar que existen todas las variables y secretos del entorno (falla nombrando el que falta).
  2. `npm ci`.
  3. `npm run bundle -w apps/api` → `apps/api/dist/{api,reconcile,seed}/index.mjs`.
  4. `npm run build -w apps/web` con `VITE_PAYMENT_GATEWAY_BASE_URL` y `VITE_PAYMENT_GATEWAY_PUBLIC_KEY`
     → `apps/web/dist`.
  5. Credenciales con `aws-actions/configure-aws-credentials` (rol `AWS_DEPLOY_ROLE_ARN`, `us-east-1`).
  6. `npm run cdk -w infra -- deploy --all --require-approval never --outputs-file cdk-outputs.json` con
     `DEPLOY_TARGET=<etapa>`.
  7. Publicar la SPA y el OpenAPI, e invalidar (abajo).
  8. Prueba de humo contra `SiteUrl` y `ApiEndpoint`, y contra `PublicApiUrl` y el dominio cuando hay dominio propio.
  9. Resumen del job con la URL de la tienda, la del API y la del OpenAPI.

Configuración de GitHub, en el entorno `dev`:

| Nombre | Tipo | Por qué |
|---|---|---|
| `AWS_ACCOUNT_ID`, `AWS_DEPLOY_ROLE_ARN` | Secretos | El repo y los logs de Actions son públicos: como secretos, GitHub los enmascara |
| `DOMAIN_NAME`, `HOSTED_ZONE_ID` | Variables | Opcionales: sin ellas no hay dominios propios. El dominio es público |
| `PAYMENT_GATEWAY_BASE_URL` | Secreto | Contiene el nombre prohibido; como secreto, GitHub lo enmascara en los logs, que son públicos |
| `PAYMENT_GATEWAY_PUBLIC_KEY` | Secreto | Es pública por diseño (va en la SPA y en el entorno de las funciones), pero así no aparece en los logs |
| `ALERT_EMAIL` | Secreto | Dato personal |
| `AUTO_DEPLOY` | Variable de repositorio | El interruptor del despliegue automático; la condición del job no ve las del entorno |

### Publicación de la SPA

```
aws s3 sync apps/web/dist/assets s3://<bucket>/assets --cache-control 'public,max-age=31536000,immutable'
aws s3 sync apps/web/dist s3://<bucket> --exclude 'assets/*' --cache-control 'no-cache'
aws s3 cp apps/api/openapi.json s3://<bucket>/openapi.json --cache-control 'no-cache' --content-type 'application/json'
aws cloudfront create-invalidation --distribution-id <id> --paths '/*'
```

- Los archivos con huella de Vite (`assets/`) se cachean un año; todo lo demás (`index.html`, el favicon,
  el OpenAPI) se revalida siempre.
- Primero los archivos con huella, después `index.html`: nadie recibe un `index.html` que apunte a algo que
  todavía no está.
- Sin `--delete`: quien tenga la versión anterior abierta puede seguir cargando sus archivos. Los viejos
  ocupan unos KB.
- `/*` cuenta como una sola ruta de invalidación (hay 1.000 gratis al mes).

### Prueba de humo (`npm run smoke -w infra -- --site <SiteUrl> --api <ApiEndpoint> [--public-api <PublicApiUrl>] [--domain <dominio>]`)

| Comprobación | Petición | Espera |
|---|---|---|
| El API responde por CloudFront | `GET <site>/api/v1/health` | 200, JSON, `Cache-Control` con `no-store` |
| Un 404 del API no se convierte en la SPA | `GET <site>/api/v1/smoke-unknown-route` | 404 con JSON |
| Un enlace profundo sirve la SPA | `GET <site>/cafes/smoke-deep-link` | 200, `text/html` |
| La portada lleva las cabeceras | `GET <site>/` | 200, `text/html`, HSTS, `nosniff`, CSP con `frame-ancestors 'none'` y `connect-src` |
| Un archivo que falta no se reescribe | `GET <site>/assets/smoke-missing.js` | 403 o 404 |
| El OpenAPI está publicado | `GET <site>/openapi.json` | 200, JSON con `openapi` |
| El API rechaza a quien se salta CloudFront | `GET <api>/api/v1/health` | 403 |
| Con `--public-api`: el API público responde | `GET <public-api>/api/v1/health` | 200, JSON, `Cache-Control` con `no-store` |
| Con `--domain`: `www` redirige | `GET https://www.<dominio>/cafes/smoke-redirect?smoke=1&q=a%20b%26c` | 301 a `https://<dominio>/cafes/smoke-redirect?smoke=1&q=a%20b%26c`: el valor codificado vuelve igual |

Nunca imprime cuerpos ni valores de cabeceras (la CSP contiene el origen de la pasarela): solo el nombre de
cada comprobación, el estado HTTP y qué faltó.

## Contratos con el backend y el frontend

Lo que la infraestructura da por hecho. Si alguno cambia, cambia aquí también.

| Con | Contrato |
|---|---|
| Backend | Paquetes en `apps/api/dist/{api,reconcile,seed}/index.mjs`, cada uno con `export const handler`, generados por `npm run bundle -w apps/api` |
| Backend | `api.handler` recibe eventos de API Gateway v2; `reconcile.handler` no recibe nada útil; `seed.handler` recibe `{ RequestType }` y devuelve `{ PhysicalResourceId, Data: { created } }` |
| Backend | Lee exactamente las variables de «Variables de entorno»; no espera que la infraestructura fije `AWS_REGION` |
| Backend | `seed` no lee los secretos de SSM (los secretos se leen al primer uso, y la siembra no usa la pasarela): su rol no tiene permiso |
| Backend | El API nunca usa `Scan` ni `DeleteItem`; solo `GSI1` como índice |
| Backend | `x-origin-verify` es la cabecera; sin ella o con otro valor, `403` |
| Backend | Los logs y la línea EMF se escriben con `process.stdout.write`, una línea JSON por evento. `console.log` en Lambda les antepone fecha, id y nivel, y CloudWatch dejaría de extraer las métricas |
| Backend | La línea EMF del barrido: espacio `LaderaStore`, una sola combinación de dimensiones `[["Stage"]]` con `Stage` igual a `STAGE`, métricas `PendingChecked`, `PendingSettled` y `PendingAlerts` (cuenta), escrita en cada ronda aunque sean ceros |
| Backend | El registro de pagado sin stock contiene el texto `PAID_WITHOUT_STOCK` |
| Backend | `apps/api/openapi.json` existe en el repo (se publica tal cual) |
| Backend | `ops:reset-demo` usa por defecto la tabla `ladera-store-<etapa>` |
| Frontend | `npm run build -w apps/web` deja la SPA en `apps/web/dist`, con los archivos con huella en `assets/` y `index.html` en la raíz |
| Frontend | Llama al API con rutas relativas (`/api/v1/…`), nunca con un dominio |
| Frontend | `VITE_PAYMENT_GATEWAY_BASE_URL` recibe el mismo valor que el backend (con `/v1`), y `VITE_PAYMENT_GATEWAY_PUBLIC_KEY`, la llave pública del sandbox |
| Frontend | Sin `<script>` en línea, sin `style=""` en el HTML, sin `<style>` inyectados, sin fuentes, imágenes ni scripts de terceros (las fuentes se sirven desde la propia SPA). Los estilos que React aplica por el DOM sí funcionan |
| Frontend | Ninguna ruta de la SPA termina en un segmento con punto |

## Costos estimados (dev, uso de demo)

| Servicio | Al mes |
|---|---|
| CloudFront, S3, Lambda, API HTTP, DynamoDB bajo demanda, Scheduler | Centavos (dentro de las capas gratuitas o casi) |
| Recuperación a un punto en el tiempo | US$0,20 por GB al mes: la tabla pesa KB |
| SSM Parameter Store (parámetros estándar) | US$0 |
| Seis alarmas | Unos US$0,70 |
| Logs (14 días) | Centavos |
| **Total** | **Menos de US$2**, con aviso del presupuesto a los US$4 reales o US$5 pronosticados |

## Runbook: lo que hace Carlos una sola vez

Comandos para Git Bash en Windows (también sirven en Linux o macOS). Requisitos: AWS CLI v2, Node 24, `gh`
con sesión iniciada, el repo clonado y `npm ci` hecho.

Los comandos locales llevan `--profile ladera-store` (o corren con `AWS_PROFILE=ladera-store`). La sesión de
SSO caduca: `aws sso login --profile ladera-store` la renueva.

**1. Cuenta y perfil.**

- En AWS Organizations, crear la cuenta miembro `ladera-store` (con un correo propio).
- En IAM Identity Center, asignar su usuario a esa cuenta con el conjunto de permisos
  `AdministratorAccess`.
- Configurar y abrir el perfil:

  ```sh
  aws configure sso --profile ladera-store      # región us-east-1, salida json
  aws sso login --profile ladera-store          # también renueva la sesión cuando caduca
  export AWS_PROFILE=ladera-store AWS_REGION=us-east-1
  aws sts get-caller-identity --profile ladera-store --query Account --output text    # el id de la cuenta nueva
  ```

- Mirar la cuota de concurrencia:
  `aws lambda get-account-settings --profile ladera-store --query AccountLimit.ConcurrentExecutions`.
  Si es 10, pedir el aumento en Service Quotas («Concurrent executions», por ejemplo a 100). Tarda y no
  bloquea.

**2. Variables de la sesión** (viven en la terminal, no en el repo):

```sh
export AWS_ACCOUNT_ID=<id de la cuenta>
export DOMAIN_NAME=ladera-store.online HOSTED_ZONE_ID=<id de la zona>     # solo con dominio propio
export ALERT_EMAIL=<correo para alarmas y presupuesto>
export GITHUB_REPOSITORY=<usuario de GitHub>/ladera-store     # exacto, con las mismas mayúsculas
export MSYS_NO_PATHCONV=1     # Git Bash: que no convierta /ladera-store/... en una ruta de Windows
```

**3. `cdk bootstrap`** (una vez por cuenta y región):

```sh
DEPLOY_TARGET=bootstrap npm run cdk -w infra -- bootstrap "aws://<id de la cuenta>/us-east-1" --profile ladera-store
```

**4. Pila `bootstrap`:**

Antes, revisar que la cuenta no tenga ya el proveedor OIDC de GitHub (`aws iam list-open-id-connect-providers --profile ladera-store`):
solo puede haber uno por URL y, si existe, la pila falla al crearlo. En una cuenta nueva no existe.

Revisar cómo forma GitHub el `sub` del token del repositorio:

```sh
gh api repos/<dueño>/<repo>/actions/oidc/customization/sub --jq .sub_claim_prefix
```

Si `use_immutable_subject` es `true` (`gh api repos/<dueño>/<repo>/actions/oidc/customization/sub --jq
.use_immutable_subject`), el `sub` lleva ids y la confianza del rol debe llevarlos. Se exporta el prefijo tal
cual lo devuelve el comando; si es el clásico (`repo:<dueño>/<repo>`), no hace falta:

```sh
export GITHUB_OIDC_SUBJECT_PREFIX=<prefijo que devolvió el comando>
```

```sh
DEPLOY_TARGET=bootstrap npm run cdk -w infra -- deploy ladera-store-bootstrap --profile ladera-store
```

Anotar la salida `DeployRoleArn`. Si el despliegue falla con «Not authorized to perform
sts:AssumeRoleWithWebIdentity», el `sub` esperado no coincide con el del token: se corrige el prefijo y se
vuelve a desplegar esta pila.

**5. Parámetros SSM de `dev`.** Las llaves se copian del panel del sandbox (sin cambiar nada allí). `read
-rs` evita que queden en el historial de la terminal:

```sh
read -rsp 'Llave privada: ' V && aws ssm put-parameter --profile ladera-store --name /ladera-store/dev/payment-gateway/private-key --type SecureString --value "$V"; unset V; echo
read -rsp 'Secreto de integridad: ' V && aws ssm put-parameter --profile ladera-store --name /ladera-store/dev/payment-gateway/integrity-secret --type SecureString --value "$V"; unset V; echo
read -rsp 'Secreto de eventos: ' V && aws ssm put-parameter --profile ladera-store --name /ladera-store/dev/payment-gateway/events-secret --type SecureString --value "$V"; unset V; echo
aws ssm put-parameter --profile ladera-store --name /ladera-store/dev/origin-verify-secret --type String \
  --value "$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")"
aws ssm get-parameters-by-path --profile ladera-store --path /ladera-store/dev --recursive --query 'Parameters[].Name'   # los cuatro nombres
```

**5 bis. Ensayo con paquetes de mentira** (recomendado apenas exista el código de `infra`, aunque el API y
la SPA no estén listos): despliega las tres pilas con las funciones de `test/fixtures` para descubrir ya lo
que depende de la cuenta nueva (verificación de CloudFront, cuotas, permisos).

```sh
read -rp 'URL base de la pasarela: ' PAYMENT_GATEWAY_BASE_URL && export PAYMENT_GATEWAY_BASE_URL
read -rp 'Llave pública: ' PAYMENT_GATEWAY_PUBLIC_KEY && export PAYMENT_GATEWAY_PUBLIC_KEY
DEPLOY_TARGET=dev LAMBDA_ASSETS_DIR=test/fixtures/lambda-assets npm run cdk -w infra -- deploy --all --profile ladera-store
```

No hace falta destruirlo: el despliegue real reemplaza el código y vuelve a correr la siembra. Mientras
tanto la alarma `reconcile-heartbeat` entra en alarma (la función de mentira no escribe métricas): es lo
esperado.

**6. GitHub.**

- Settings → Environments → New environment `dev`; en «Deployment branches and tags», solo `main`.
- Variables y secretos del entorno (`gh secret set` pide el valor sin dejarlo en el historial):

  ```sh
  gh secret set AWS_ACCOUNT_ID --env dev --body "$AWS_ACCOUNT_ID"
  gh secret set AWS_DEPLOY_ROLE_ARN --env dev --body '<DeployRoleArn del paso 4>'
  gh variable set DOMAIN_NAME --env dev --body "$DOMAIN_NAME"        # solo con dominio propio
  gh variable set HOSTED_ZONE_ID --env dev --body "$HOSTED_ZONE_ID"  # solo con dominio propio
  gh secret set PAYMENT_GATEWAY_BASE_URL --env dev      # URL base del API del sandbox, con /v1
  gh secret set PAYMENT_GATEWAY_PUBLIC_KEY --env dev    # llave pública del sandbox
  gh secret set ALERT_EMAIL --env dev
  gh variable set AUTO_DEPLOY --body false              # de repositorio; true cuando quiera despliegue automático
  ```

  Si las dos están vacías, el flujo lo avisa (`::notice::`) y despliega sin dominios propios: un despliegue
  que los tenía los pierde. Si solo una está puesta, falla (`::error::`) antes de hacer nada.

**7. Primer despliegue**, cuando `feat/api`, `feat/web` y `feat/infra` estén fusionadas en `main`:

```sh
gh workflow run deploy.yml -f stage=dev
gh run watch
```

La primera vez CloudFront tarda entre 5 y 15 minutos en quedar lista. Si el flujo falla antes de
desplegar, el mismo despliegue puede hacerse desde la máquina de Carlos:

```sh
npm run bundle -w apps/api
read -rp 'URL base de la pasarela: ' VITE_PAYMENT_GATEWAY_BASE_URL && read -rp 'Llave pública: ' VITE_PAYMENT_GATEWAY_PUBLIC_KEY
export VITE_PAYMENT_GATEWAY_BASE_URL VITE_PAYMENT_GATEWAY_PUBLIC_KEY PAYMENT_GATEWAY_BASE_URL="$VITE_PAYMENT_GATEWAY_BASE_URL" PAYMENT_GATEWAY_PUBLIC_KEY="$VITE_PAYMENT_GATEWAY_PUBLIC_KEY"
npm run build -w apps/web
DEPLOY_TARGET=dev npm run cdk -w infra -- deploy --all --outputs-file cdk-outputs.json --profile ladera-store
# luego los cuatro comandos de «Publicación de la SPA», con --profile ladera-store, el bucket y la distribución de infra/cdk-outputs.json
```

**8. Confirmar la suscripción** del correo que manda SNS («AWS Notification - Subscription
Confirmation»).

**9. Reiniciar la demo** antes de enviar el enlace (con el perfil del paso 1):

```sh
AWS_PROFILE=ladera-store npm run ops:reset-demo -w apps/api -- --stage dev --purge
```

**10. Las URLs** salen en el resumen del job de despliegue, o con:

```sh
aws cloudformation describe-stacks --profile ladera-store --stack-name ladera-store-dev-web --query 'Stacks[0].Outputs'
aws cloudformation describe-stacks --profile ladera-store --stack-name ladera-store-dev-api --query 'Stacks[0].Outputs'
```

- Tienda: `SiteUrl` (`https://<algo>.cloudfront.net`). Con dominio propio, `SiteUrl` es `https://<dominio>` y
  la pila del API da además `PublicApiUrl` (`https://api.<dominio>`).
- API: `<SiteUrl>/api/v1`. OpenAPI: `<SiteUrl>/openapi.json`.

**11. Verificar.**

- `npm run smoke -w infra -- --site <SiteUrl> --api <ApiEndpoint>`: todo en `ok`. Con dominio propio, agregar
  `--public-api <PublicApiUrl> --domain <dominio>`.
- A los 25 minutos del primer despliegue, ninguna alarma en `ALARM`:
  `aws cloudwatch describe-alarms --profile ladera-store --alarm-name-prefix ladera-store-dev --state-value ALARM --query 'MetricAlarms[].AlarmName'`.
  Hasta entonces `reconcile-heartbeat` puede seguir en `ALARM` (unos 15 a 20 minutos): necesita las primeras
  métricas EMF del barrido. Es lo esperado, y SNS manda un correo al volver a OK.
- En el navegador: portada, detalle de un café, carrito y pago con la tarjeta de prueba que aprueba; la
  consola sin errores de CSP.

**12. Rotar el secreto de origen** (solo si se sospecha que se filtró). Se cambia el parámetro y se vuelve a
desplegar: CloudFormation lee el valor en cada despliegue y CloudFront empieza a mandar el nuevo.

```sh
aws ssm put-parameter --profile ladera-store --name /ladera-store/dev/origin-verify-secret --type String --overwrite \
  --value "$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")"
aws lambda update-function-configuration --profile ladera-store --function-name ladera-store-dev-api --description "origin secret rotated $(date +%F)"
gh workflow run deploy.yml -f stage=dev
```

Cambiar la configuración de la función hace que los contenedores nuevos lean el secreto. Hasta entonces los
calientes conservan el valor anterior y responden `403`; después, la prueba de humo del mismo despliegue
debe salir en `ok`.

**Desmontar** (si hiciera falta): `DEPLOY_TARGET=dev npm run cdk -w infra -- destroy --all --profile ladera-store`.
La tabla y los parámetros SSM quedan; se borran a mano si se quiere empezar de cero. Nunca se borra una sola
pila de la etapa, ni con `cdk destroy <pila>` ni desde la consola: las pilas leen salidas de las otras sin que
CloudFormation lo impida, y `destroy --all` las borra en el orden correcto.

## Riesgos conocidos

- **Cuenta nueva sin verificar para CloudFront.** Algunas cuentas nuevas reciben «Your account must be
  verified before you can add new CloudFront resources». El remedio es un caso de soporte («Account and
  billing»), que puede tardar horas. Por eso conviene hacer los pasos 1 a 6 cuanto antes, y si aparece,
  abrir el caso en el acto.
- **Cuota de concurrencia de 10.** Los límites del API la respetan, pero un pico la puede tocar; la alarma
  `api-throttles` lo dice. El aumento de cuota se pide en el paso 1.
- **El `sub` del token de GitHub.** Si la organización o el repo personalizan el formato del `sub` (por
  ejemplo, con ids en vez de nombres), el rol no se deja asumir. El primer despliegue lo muestra con un
  «Not authorized to perform sts:AssumeRoleWithWebIdentity»; se corrige con `GITHUB_OIDC_SUBJECT_PREFIX`
  (paso 4) y se vuelve a desplegar la pila `bootstrap`.
- **CSP estricta.** Si la SPA trae algo en línea o de terceros, fallará solo en AWS. La prueba en el
  navegador del paso 11 lo detecta.
- **Referencias entre pilas.** Las pilas leen salidas de otras con `Fn::GetStackOutput`, sin _exports_: nada
  impide borrar a mano una pila de la que otra depende. Se destruye todo con `destroy --all`, nunca una sola.

## Decisiones de diseño (para confirmar)

- Solo `dev`; `prod` queda listo en el código (otro entorno de GitHub, otros parámetros, tabla y
  pilas protegidas contra borrado), siempre con el sandbox.
- `DEPLOY_TARGET` separa la pila `bootstrap` de las de la etapa; `AWS_ACCOUNT_ID` fija la cuenta de cada
  pila.
- La cabecera secreta en un parámetro SSM `String`, porque CloudFront no puede recibir un `SecureString`.
- Enlaces profundos con una función de CloudFront en el comportamiento por defecto; ninguna respuesta de
  error personalizada.
- La SPA se publica con `aws s3 sync` desde el flujo, con caché larga solo para `assets/`.
- La pila web le concede al rol de despliegue su bucket y su distribución exactos.
- Despliegue automático solo después del CI en verde y con `AUTO_DEPLOY`; siempre posible a mano.
- La URL de la pasarela, su llave pública, el correo de alertas, la cuenta y el rol, como secretos de GitHub
  (enmascarados en logs públicos); el dominio y su zona, como variables.
- CSP sin `'unsafe-inline'` en ningún lado.
- `PriceClass_All`, por las ubicaciones de Sudamérica.
- Límites de 10 por segundo (ráfaga 20) en el API y de 2 por segundo (ráfaga 5) en pagar y consultar el
  pedido.
- Seis alarmas, incluido el latido del barrido, por correo a través de SNS; presupuesto de US$5.

## Lo que queda a criterio de quien implementa

- La forma interna de los _constructs_, siempre que los nombres, los valores y las salidas sean los de este
  documento.
- Los textos de los mensajes de error de la configuración y de la prueba de humo.
- Los identificadores lógicos de CloudFormation (salvo las salidas, que son contrato).
- Las banderas de contexto de `cdk.json`: las que genera `cdk init` con la versión fijada del CLI.
