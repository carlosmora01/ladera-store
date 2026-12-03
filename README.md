# Ladera Store

Tienda de cafés de un solo lote de Medellín. La persona elige cafés, escribe los datos de su tarjeta y de entrega, revisa un resumen, paga en el sandbox de una pasarela de pagos y ve el estado final del pago. No se mueve dinero real.

Es un monorepo con una SPA (React 19 y Redux Toolkit), un API (NestJS sobre AWS Lambda y DynamoDB) y la infraestructura como código (AWS CDK). La SPA y el API salen por la misma distribución de CloudFront: un solo origen, sin CORS.

El sistema está diseñado alrededor de tres garantías:

1. **Cobrar exactamente lo que la persona vio, y nunca dos veces**, aunque la red falle o el botón se pulse dos veces.
2. **No vender una bolsa que no existe**, aunque dos personas paguen la última al mismo tiempo.
3. **Quedar en un estado correcto pase lo que pase con la pasarela**: aprueba, rechaza, tarda, se cae o avisa dos veces.

## Contenido

[Entregables](#entregables) · [Flujo de usuario](#flujo-de-usuario-y-tarjetas-de-prueba) · [Arquitectura](#arquitectura) · [Modelo de datos](#modelo-de-datos) · [API](#api) · [Seguridad](#seguridad) · [Frontend](#frontend) · [Infraestructura y despliegue](#infraestructura-y-despliegue) · [Pruebas](#pruebas) · [Desarrollo local](#desarrollo-local) · [Estructura del proyecto](#estructura-del-proyecto) · [Decisiones de diseño](#decisiones-de-diseño)

## Entregables

| Entregable                               | Dónde                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tienda desplegada                        | https://ladera-store.online                                                                                                                                                                                                                                                                                                           |
| API desplegada (base `/api/v1`)          | https://api.ladera-store.online/api/v1 (por ejemplo, [`/products`](https://api.ladera-store.online/api/v1/products)). La tienda usa la misma API en `https://ladera-store.online/api/v1`.                                                                                                                                             |
| Swagger (OpenAPI) público                | [Swagger UI](https://ladera-store.online/docs/index.html), en el mismo origen del API: «Try it out» funciona contra el despliegue. Carga el documento público [`openapi.json`](https://ladera-store.online/openapi.json). El mismo documento está versionado en `apps/api/openapi.json` y, en local, Swagger UI queda en `/api/docs`. |
| Colección de Postman                     | [`docs/postman/ladera-store.postman_collection.json`](docs/postman/ladera-store.postman_collection.json): se importa en Postman (Import → File). `baseUrl` ya apunta al API desplegado; `gatewayBaseUrl` y `gatewayPublicKey` se llenan con los datos del sandbox.                                                                    |
| Modelo de datos                          | [Modelo de datos](#modelo-de-datos): tabla única de DynamoDB, llaves, índice y patrones de acceso                                                                                                                                                                                                                                     |
| Cobertura de pruebas (Jest, mínimo 80 %) | Tabla siguiente y comandos para reproducirla en [Pruebas](#pruebas)                                                                                                                                                                                                                                                                   |

### Cobertura de pruebas

| Workspace             | Sentencias | Ramas   | Funciones | Líneas  |
| --------------------- | ---------- | ------- | --------- | ------- |
| `apps/api` (backend)  | 99,56 %    | 96,01 % | 99,56 %   | 99,56 % |
| `apps/web` (frontend) | 99,03 %    | 97,58 % | 94,93 %   | 99,03 % |
| `infra` (CDK)         | 100 %      | 98,26 % | 100 %     | 100 %   |

Pruebas: 782 en `apps/api` (incluidas las de DynamoDB Local), 765 en `apps/web` y 188 en `infra`, todas en verde.

El umbral de 80 % está configurado en Jest para las cuatro métricas de cada workspace y el CI falla por debajo. La meta es 90 %.

```sh
npm run test:cov              # pruebas de la guardia de nombres + las de cada workspace
npm run test:cov -w apps/api
npm run test:cov -w apps/web
```

## Flujo de usuario y tarjetas de prueba

1. **Catálogo.** Seis cafés con stock, filtros y orden. Se agregan al carrito o se compran directo.
2. **Tarjeta y entrega.** Modal de dos pasos. La tarjeta se tokeniza en el navegador contra la pasarela; el backend nunca ve el número ni el CVC. Hay que aceptar los dos contratos que exige la pasarela; el API los pide a la pasarela por su ruta oficial (`GET /checkout/terms`) y la SPA trae unos nuevos en cada intento.
3. **Resumen.** El total es la cotización del backend, no un cálculo de la SPA. Al pagar, ese mismo total viaja como `expectedTotalInCents`.
4. **Estado final.** Aprobado, rechazado, con error o anulado. Si el pago tarda más de 15 s, aparece «Tu pago sigue en proceso» y se puede salir sin perderlo.
5. **Vuelta al catálogo** con el stock actualizado (tras aprobar, cuenta regresiva de 20 s).

Además: **Mi pedido** consulta un pedido sin cuenta, con la referencia (`LAD-` y diez caracteres, por ejemplo `LAD-7K2Q9DXM4P`) y el correo.

Reglas del negocio (`checkout.constants.ts`):

| Regla                                             | Valor                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------- |
| IVA, sobre los productos                          | 19 %, guardado en la transacción (`vatInCents`)                           |
| Tarifa base, una vez por pedido                   | 2.900 COP                                                                 |
| Envío, una vez por pedido sin importar las bolsas | 9.000 COP                                                                 |
| Bolsas por café / cafés distintos por pedido      | de 1 a 5 / de 1 a 6                                                       |
| Cuotas                                            | de 1 a 36                                                                 |
| Entrega                                           | de 2 a 4 días hábiles después de aprobado (lunes a viernes, sin festivos) |

Tarjetas del sandbox de la pasarela:

| Número                                                    | Resultado                                                                                |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `4242 4242 4242 4242`                                     | Aprobada                                                                                 |
| `4111 1111 1111 1111`                                     | Rechazada                                                                                |
| `2303 7799 5100 0297` (Mastercard)                        | Aprobada                                                                                 |
| `2303 7799 5100 0354` (Mastercard)                        | Termina en error                                                                         |
| Otros números válidos (por ejemplo `5555 5555 5555 4444`) | La pasarela los rechaza al tokenizar: la tienda marca el número y no crea la transacción |

Verificado contra el sandbox real: el cobro siempre empieza `PENDING` y se resuelve en 1 a 5 s; los tokens de aceptación sirven para un solo intento, así que la tienda pide unos nuevos en cada pago; el titular debe tener al menos 5 caracteres. Casos que conviene probar en la tienda desplegada (vencimiento futuro, CVC `123`, titular «Jose Perez»):

| Caso                                                    | Debe pasar                                             |
| ------------------------------------------------------- | ------------------------------------------------------ |
| `4111` rechazada y, sin recargar, `4242`                | Rechazado y luego aprobado (tokens nuevos por intento) |
| `4242` y recargar la página mientras procesa            | El pago se retoma y termina aprobado                   |
| `4242` con 36 cuotas                                    | Aprobado                                               |
| Tarjeta vencida, CVC de 2 dígitos o titular de 3 letras | Validación en el formulario, sin llamar a la pasarela  |
| Referencia `LAD-…` y correo en «Mi pedido»              | Muestra el estado y la entrega                         |

Con los dobles de desarrollo existe, además, `4000 0000 0000 0002`, que simula un pago lento. No existe en el sandbox real.

**Alcance.** No hay cuentas, correos ni notificaciones (ningún texto los promete), reembolsos iniciados por la tienda, envíos reales ni otros medios de pago. La entrega nace en `PREPARING` y ahí se queda.

## Arquitectura

### Vista general

```
 Navegador ──HTTPS──▶ CloudFront ──┬── /*     ──▶ S3 privado: la SPA y /openapi.json
     │                             │
     │                             └── /api/* ──▶ API HTTP ──▶ Lambda api ──┬──▶ DynamoDB
     │                                                                      ├──▶ SSM (llaves)
     │                                                                      └──▶ pasarela de pagos (sandbox)
     │
     └── tokeniza la tarjeta, con la llave pública ──▶ pasarela de pagos (sandbox)

 EventBridge, cada 5 min ──▶ Lambda reconcile ──▶ DynamoDB y pasarela de pagos
 Alarmas de CloudWatch ──▶ SNS ──▶ correo
 GitHub Actions ──OIDC──▶ rol de despliegue ──▶ cdk deploy · s3 sync · invalidación
```

| Capa            | Tecnología                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------- |
| Frontend        | Vite 8, React 19, Redux Toolkit 2 con RTK Query, React Router 8, Zod 4                        |
| Backend         | NestJS 12 sobre Fastify, TypeScript 6.0.3 en ESM, Zod 4; Lambda con Node 24 en arm64 y 512 MB |
| Datos           | DynamoDB bajo demanda, tabla única                                                            |
| Infraestructura | AWS CDK en TypeScript, `us-east-1`                                                            |
| Pruebas         | Jest 30 con `@swc/jest`; React Testing Library en la SPA                                      |

### Backend: hexagonal con ROP

Tres módulos, cada uno dueño de sus datos y sin importar a los otros. La composición (`src/composition/`) construye los adaptadores y conecta los puertos entre módulos con tipado estructural.

```
  composición: crea los adaptadores (memoria o AWS) y conecta los puertos
           │                           │                         │
           ▼                           ▼                         ▼
  ┌─────────────────┐       ┌────────────────────┐     ┌──────────────────┐
  │ catalog         │       │ checkout           │     │ payments         │
  │ productos, stock│◀──────│ cotizar, pagar,    │────▶│ la pasarela:     │
  │                 │       │ transacciones,     │◀────│ cobrar, consultar│
  │                 │       │ clientes, entregas │     │ y su webhook     │
  └─────────────────┘       └────────────────────┘     └──────────────────┘
```

| Capa de cada módulo      | Qué es                                                    | Importa solo                            |
| ------------------------ | --------------------------------------------------------- | --------------------------------------- |
| `domain/`                | Entidades, objetos de valor, reglas y errores del negocio | `shared/domain`                         |
| `application/ports/`     | Interfaces de lo que el caso de uso necesita del exterior | `domain`, `shared`                      |
| `application/use-cases/` | Un caso de uso por archivo, que devuelve `Result`         | Lo anterior                             |
| `adapters/in/`           | Controladores HTTP, webhook y DTOs                        | `application`, `shared`                 |
| `adapters/out/`          | DynamoDB, memoria, la pasarela y sus _mappers_            | `application/ports`, `domain`, `shared` |

Las reglas (sin Nest, SDK de AWS, Zod ni `node:*` en `domain` y `application`; un módulo no importa a otro; sin carpetas `utils`, `helpers` ni `common`; máximo 300 líneas por archivo) las verifica `dependency-cruiser` en el CI. Nest queda en el borde (rutas, validación, filtros, Swagger); el núcleo se cablea a mano en TypeScript, así que un cableado incompleto no compila.

**Railway Oriented Programming.** `Result<T, E>` y `AsyncResult` son propios (`map`, `mapErr`, `andThen`, `tap`, `match`). Un caso de uso se lee como una vía de tren: el primer error recorre el resto sin ejecutarlo.

```ts
execute(input: PlaceOrderInput): AsyncResult<PlaceOrderOutcome, PlaceOrderError> {
  return this.quoteOrder(input.items)
    .andThen((quote) => ensureExpectedTotal(quote, input.expectedTotal))
    .andThen((quote) => Transaction.place({ ...input, quote, ...this.now() }))
    .andThen((transaction) => this.reserveAndCreate(transaction, input))
    .andThen((placed) => this.charge(placed, input.payment))
    .map(toPlaceOrderOutcome);
}
```

Los errores del negocio (café agotado, total que cambió, clave reutilizada) viajan como valores, con un `code` estable que es el contrato con el cliente. Las fallas de infraestructura lanzan una excepción que el filtro global convierte en `500` o `503` genérico, con el detalle en el log. Un solo lugar traduce `Result` a HTTP.

### Frontend: puertos y adaptadores

| Carpeta (`apps/web/src`) | Rol                                                                         | Regla                                                          |
| ------------------------ | --------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `domain/`                | Tipos y reglas puras (carrito, tarjeta, dinero, fechas, referencia)         | No importa React, Redux ni Zod                                 |
| `ports/`                 | `StoreApi`, `PaymentGateway`, `KeyValueStorage` y sus errores               | Solo `domain`                                                  |
| `adapters/`              | `http/`, `gateway/`, `fake/` y `storage/`: implementaciones intercambiables | Solo `app/build-ports.ts` y `main.tsx` los importan            |
| `store/`                 | Slices, RTK Query, `payOrder`, vigilante de pagos, persistencia             | Recibe los puertos por `extraArgument`; no importa adaptadores |
| `ui/`                    | Componentes presentacionales (datos por props, eventos por callbacks)       | No importa `store`, `ports`, `adapters` ni `app`               |
| `app/`                   | Rutas, guardas, pantallas y hooks que unen store, puertos y UI              | —                                                              |

ESLint (`no-restricted-imports`) hace cumplir estas reglas. Con los adaptadores `fake` la SPA corre completa sin backend, y las pruebas no necesitan red ni mocks de módulos.

### Cómo se confirma un pago

El estado final lo informa la pasarela, y la tienda lo recibe por tres vías idempotentes:

| Vía                              | Cuándo actúa                                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Webhook (`transaction.updated`)  | Principal. Se valida la forma, se verifica la firma SHA-256 en tiempo constante y se comprueba el ambiente. Firma inválida: `401`     |
| Consulta al leer                 | Si la SPA pide una transacción `PENDING` y nadie preguntó a la pasarela en los últimos 5 s, el backend pregunta y aplica la respuesta |
| Barrido programado (`reconcile`) | Cada 5 minutos consulta las `PENDING` de más de 2 minutos                                                                             |

En el despliegue de demostración **el webhook no está registrado**: la cuenta de comercio del sandbox es compartida y no se modifica. El endpoint existe y verifica firmas, pero las otras dos vías bastan: con alguien mirando, la SPA sondea cada 1 s (3 s después de 15 s); sin nadie mirando, el barrido resuelve el pago unos 7 minutos después como máximo.

Estados de la transacción:

```
            ┌── approved ──▶ APPROVED ── voided ──▶ VOIDED
 PENDING ───┼── declined ──▶ DECLINED
            ├── error ─────▶ ERROR
            └── voided ────▶ VOIDED
```

| Paso                                     | Efecto, en la misma escritura atómica                      |
| ---------------------------------------- | ---------------------------------------------------------- |
| `PENDING → APPROVED`                     | Nace la entrega (`PREPARING`). El stock ya estaba apartado |
| `PENDING → DECLINED`, `ERROR` o `VOIDED` | Se devuelve el stock apartado                              |
| `APPROVED → VOIDED`                      | La entrega pasa a `CANCELLED` y se devuelve el stock       |

Cada paso está condicionado al estado y a la versión leídos, así que un aviso repetido no cambia nada. Cada cierre guarda `closedBy` (`gateway` o `store`). Si la pasarela no respondió al cobrar, la transacción queda `PENDING` sin cobro registrado, porque pudo haber cobrado: solo se cierra como `ERROR` tras 24 h. Si después llega un `APPROVED` para una transacción cerrada por la tienda, el aviso gana y se vuelve a apartar el stock; si ya no alcanza, la entrega queda en `ON_HOLD` y salta la alarma `paid-without-stock`. Nunca se libera el stock de un pago sin confirmar ni se marca como fallido uno cobrado.

### Idempotencia y concurrencia

- **`Idempotency-Key`** (UUID, obligatoria en `POST /transactions`). La misma clave con el mismo cuerpo devuelve la misma transacción (`200` y `Idempotent-Replayed: true`); con otro cuerpo, `422 IDEMPOTENCY_KEY_REUSED`. La clave se guarda en la misma escritura atómica y vence a las 24 h.
- **`expectedTotalInCents`.** El backend recalcula el total con los precios actuales. Si no coincide con el que vio la persona, responde `409 AMOUNT_MISMATCH` con la cotización nueva y no cobra nada.
- **Stock.** Apartar el stock de cada café, crear la transacción, su referencia, la clave de idempotencia y el cliente es **un solo `TransactWriteItems`**. El stock se aparta con la condición `stock >= cantidad`: si dos personas pagan la última bolsa, DynamoDB deja pasar una y la otra recibe `409 OUT_OF_STOCK` con lo disponible. La referencia (`LAD-…`) es aleatoria, única por condición de escritura, y es la que recibe la pasarela, así que repetir el cobro nunca crea un segundo cargo.
- **Frontend.** `payOrder` reutiliza la clave si y solo si el cuerpo es idéntico, y un intento sin respuesta se reenvía tal cual antes de cualquier otro (ver [Frontend](#frontend)).

## Modelo de datos

Una sola tabla, `ladera-store-<etapa>`: modo bajo demanda, recuperación a un punto en el tiempo, cifrado y retención al borrar la pila. Llaves genéricas `PK` y `SK`, un índice disperso `GSI1` y TTL sobre `expiresAt`.

Cada ítem dice qué es en el atributo `entityType`: `Product`, `Transaction`, `Delivery`, `Customer`, `Reference`, `Charge` o `Idempotency`. Al leer, un ítem con otro tipo se rechaza.

| Entidad      | `PK`                            | `SK`          | Contenido                                                                                                                                                                                                                                                  |
| ------------ | ------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Producto     | `PRODUCT`                       | `<productId>` | Datos del lote, `stock`, `priceInCents`, foto (`image`), `version`                                                                                                                                                                                         |
| Transacción  | `TRANSACTION#<id>`              | `TRANSACTION` | `reference`, `status`, líneas con precio congelado, montos, cliente, dirección, cuotas, tarjeta (franquicia y últimos 4), `chargeId`, `gatewayCheckedAt`, `closedBy`, `version`. Mientras está `PENDING`: `GSI1PK = PENDING` y `GSI1SK = <createdAt>#<id>` |
| Entrega      | `TRANSACTION#<id>`              | `DELIVERY`    | Estado, dirección, ventana estimada                                                                                                                                                                                                                        |
| Referencia   | `REFERENCE#<reference>`         | `REFERENCE`   | `transactionId`: unicidad y búsqueda por referencia                                                                                                                                                                                                        |
| Cobro        | `CHARGE#<chargeId>`             | `CHARGE`      | `transactionId`: para avisos sin referencia                                                                                                                                                                                                                |
| Cliente      | `CUSTOMER#<correo normalizado>` | `CUSTOMER`    | `customerId`, nombre, teléfono, primera y última compra                                                                                                                                                                                                    |
| Idempotencia | `IDEMPOTENCY#<clave>`           | `IDEMPOTENCY` | `requestHash`, `transactionId`, `expiresAt` (24 h, TTL)                                                                                                                                                                                                    |

```
Tabla ladera-store-<etapa>   ·   PK + SK   ·   GSI1 (GSI1PK + GSI1SK, disperso)   ·   TTL: expiresAt

PK                    SK             Notas
PRODUCT               <productId>    6 cafés en una partición: un Query los lista
TRANSACTION#<id>      TRANSACTION    GSI1PK = PENDING, GSI1SK = <createdAt>#<id>, solo mientras está PENDING
TRANSACTION#<id>      DELIVERY       mismo PK: un Query trae la transacción y su entrega
REFERENCE#<ref>       REFERENCE      apunta a la transacción; garantiza referencias únicas
CHARGE#<chargeId>     CHARGE         apunta a la transacción; resuelve avisos sin referencia
CUSTOMER#<correo>     CUSTOMER       cliente por correo normalizado
IDEMPOTENCY#<clave>   IDEMPOTENCY    expiresAt = ahora + 24 h (TTL)

GSI1 (barrido)        PENDING        Query con GSI1SK anterior a "hace 2 minutos"

POST /transactions = un solo TransactWriteItems
  ├─ Update  PRODUCT/<id>           condición: stock >= n   (uno por café)
  ├─ Put     TRANSACTION#<id>       condición: no existe
  ├─ Put     REFERENCE#<ref>        condición: no existe
  ├─ Put     IDEMPOTENCY#<clave>    condición: no existe
  └─ Put     CUSTOMER#<correo>      crea o actualiza
```

Patrones de acceso (ninguno usa `Scan`; el rol de la función ni siquiera tiene ese permiso):

| Acceso                                               | Operación                                                                        | Lectura                                       |
| ---------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------- |
| Listar el catálogo                                   | `Query PK = PRODUCT`                                                             | Eventual                                      |
| Leer productos para cotizar                          | `BatchGetItem` de los ids del carrito                                            | Eventual: la condición de la escritura decide |
| Pagar                                                | Un `TransactWriteItems`                                                          | —                                             |
| Transacción con su entrega                           | `Query PK = TRANSACTION#<id>` (trae los dos ítems)                               | Fuerte                                        |
| Buscar por referencia (consulta del pedido, webhook) | `GetItem REFERENCE#…` y luego la transacción                                     | Fuerte                                        |
| Resolver un pago                                     | Un `TransactWriteItems` condicionado al estado                                   | —                                             |
| Pendientes para el barrido                           | `Query GSI1`, `GSI1PK = PENDING`, `GSI1SK` anterior a hace 2 minutos, con límite | Eventual                                      |
| Repetición de un pago                                | `GetItem IDEMPOTENCY#…`, solo si la escritura chocó con esa clave                | Fuerte                                        |

`stock` es lo disponible para vender: baja al apartar y vuelve si el pago no se aprueba. El dinero son enteros en centavos con moneda `COP`; el API expone `amountInCents`. La siembra escribe cada café con `attribute_not_exists(PK)`: volver a desplegar no toca el stock existente.

## API

Base `/api/v1`. Documentación: [Swagger UI](https://ladera-store.online/docs/index.html) y la [colección de Postman](docs/postman/ladera-store.postman_collection.json).

| Método | Ruta                            | Qué hace                                                                                                            | Errores principales                                                                   |
| ------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET`  | `/health`                       | Vida del servicio                                                                                                   | —                                                                                     |
| `GET`  | `/products`                     | Catálogo con stock                                                                                                  | —                                                                                     |
| `GET`  | `/products/{productId}`         | Un café                                                                                                             | `404 PRODUCT_NOT_FOUND`                                                               |
| `GET`  | `/checkout/terms`               | Los dos contratos de la pasarela con tokens de aceptación nuevos (de un solo uso)                                   | `503 PAYMENT_GATEWAY_UNAVAILABLE`                                                     |
| `POST` | `/checkout/quotes`              | Cotiza: líneas, tarifa base, envío y total                                                                          | `400`, `404 PRODUCT_NOT_FOUND`, `409 OUT_OF_STOCK`                                    |
| `POST` | `/transactions`                 | Crea la transacción `PENDING`, aparta el stock y cobra. `201` crea, `200` repite                                    | `400`, `404`, `409 OUT_OF_STOCK`, `409 AMOUNT_MISMATCH`, `422 IDEMPOTENCY_KEY_REUSED` |
| `GET`  | `/transactions/{transactionId}` | Estado de una transacción (consulta la pasarela si sigue pendiente). Correo enmascarado y solo la ciudad de entrega | `404 TRANSACTION_NOT_FOUND`                                                           |
| `POST` | `/transactions/lookup`          | Mi pedido, por referencia y correo. `POST` para que el correo no quede en los logs de acceso                        | `404 TRANSACTION_NOT_FOUND` (igual si el correo no coincide)                          |
| `POST` | `/webhooks/payment-gateway`     | Avisos de la pasarela                                                                                               | `401` firma inválida, `500` para que reintente                                        |

Clientes y entregas no tienen endpoints propios: nacen y se leen con la transacción.

Todo error tiene la misma forma. Su `kind` decide el estado HTTP (`validation` 400, `unauthorized` 401, `not_found` 404, `conflict` 409, `unprocessable` 422, `unavailable` 503) y la SPA muestra su propio texto según `code`, nunca `message`.

```json
{
  "error": {
    "code": "OUT_OF_STOCK",
    "message": "Some coffees do not have enough bags.",
    "details": { "shortages": [{ "productId": "geisha-narino", "available": 1 }] },
    "requestId": "c0a8…"
  }
}
```

Fuera del código de la aplicación, la infraestructura responde `403` a quien llame al API sin pasar por CloudFront y `429` al superar los límites de tasa.

## Seguridad

Medidas alineadas con el OWASP Top 10 (control de acceso, configuración segura, inyección, diseño inseguro, registro y monitoreo, integridad de software y datos).

| Área                       | Medida                                                                                                                                                                                                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Datos de tarjeta           | La tarjeta se tokeniza en el navegador con la llave pública de la pasarela. El número y el CVC solo existen en el formulario y en esa petición: no entran a Redux (ni a `meta.arg`), a `localStorage`, a la URL, a un log ni a un mensaje de error. El backend solo recibe el token y no lo guarda |
| Transporte                 | Solo HTTPS: la SPA redirige y `/api/*` no acepta HTTP; `upgrade-insecure-requests`; HSTS con `max-age=63072000`; TLS 1.2 como mínimo; bucket de S3 privado, solo por HTTPS y accesible solo desde CloudFront (OAC)                                                                                 |
| CSP estricta               | `default-src 'self'; script-src 'self'; style-src 'self'`, sin `'unsafe-inline'` ni terceros; `connect-src` solo permite el origen y la pasarela; `frame-ancestors 'none'`. El build no tiene nada en línea y `check-dist.mjs` lo comprueba en cada `verify`                                       |
| Otras cabeceras            | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Cache-Control: no-store` en el API                                                                                                                |
| El API solo por CloudFront | CloudFront agrega la cabecera secreta `x-origin-verify` y el API responde `403` sin ella, así las cabeceras y los límites aplican siempre                                                                                                                                                          |
| Abuso                      | Límites de tasa en API Gateway: 10 peticiones/s (ráfaga 20) en general y 2/s (ráfaga 5) para pagar y consultar el pedido. La consulta del pedido no permite enumerar: referencias aleatorias y la misma respuesta si el correo no coincide                                                         |
| Entrada                    | Zod en todos los bordes: peticiones, avisos y respuestas de la pasarela, variables de entorno y datos leídos de DynamoDB y de `localStorage`. Cuerpos de hasta 16 KB y longitudes máximas                                                                                                          |
| Integridad del pago        | El total lo calcula el backend; idempotencia; escritura atómica condicionada; firma de integridad en cada cobro y verificación de la firma del webhook                                                                                                                                             |
| Datos personales           | `GET /transactions/{id}` devuelve el correo enmascarado y solo la ciudad. Los logs llevan ids, códigos y duraciones, nunca cuerpos, cabeceras, tokens, nombres, correos ni direcciones. `no-console` en `src/` de la SPA                                                                           |
| Secretos                   | Llaves de la pasarela en SSM Parameter Store (`SecureString`), con permiso solo sobre esos parámetros. Nada en el repo. La SPA solo recibe la llave pública, y el build falla si no tiene el prefijo de sandbox                                                                                    |
| Permisos mínimos           | Cada función puede usar solo su tabla y sus parámetros: sin `Scan`, sin `DeleteItem`, sin `dynamodb:*`                                                                                                                                                                                             |
| Despliegue                 | GitHub Actions asume un rol por OIDC (sin llaves de AWS de larga vida). La confianza exige `sub` exacto del entorno `dev`, que solo admite despliegues desde `main`: ni otra rama, ni un PR, ni un fork lo obtienen                                                                                |
| Repositorio                | Guardia de nombres (`npm run check:names`): falla si un nombre prohibido aparece en el árbol, en el historial o en el nombre de una rama; corre en el gancho `pre-push` y en el CI. Dependencias con versiones exactas                                                                             |

## Frontend

**Mobile first.** Referencia mínima: iPhone SE (1334 × 750 píxeles físicos, 375 × 667 en CSS). Layout con flexbox y grid, sin desbordes horizontales. El carrito ocupa la pantalla completa en móvil y pasa a panel lateral de 420 px desde 640 px; el modal de datos es una hoja completa en móvil; la grilla del catálogo tiene 2 columnas y 3 desde 960 px.

**Navegadores.** Las dos últimas versiones de Chrome, Edge y Firefox, y Safari en iOS y macOS 16 o superior (el objetivo `baseline-widely-available` de Vite 8). Revisado con Playwright en Chromium, Firefox y WebKit a 375 × 667 y 1280 × 800 (catálogo, detalle, carrito, datos, resumen, estados del pago y Mi pedido): sin desbordes horizontales, el botón principal de cada paso visible sin desplazarse y sin errores de consola.

**Rutas reales.** `/` catálogo · `/cafes/:productId` detalle · `/pedido` Mi pedido · `/pago/:transactionId` estado del pago · `/carrito`, `/pago/datos` y `/pago/resumen` como _overlays_ sobre la página de fondo. Con guardas: sin carrito no hay checkout, y con un pago en curso solo se llega a su estado.

**Tarjeta.** Se detectan Visa y Mastercard a partir del número. El formulario vive en el estado local del modal y se vacía en cuanto hay token; Redux solo recibe el resumen (token, franquicia, últimos 4, titular, cuotas y vencimiento). El token se reutiliza como máximo 30 minutos, o hasta su vencimiento si es antes; después se pide la tarjeta de nuevo.

**Pagar sin riesgos.** `payOrder` es un _thunk_ sin argumentos que lee todo del estado (nada sensible queda en `meta.arg`). La clave de idempotencia se reutiliza si y solo si el cuerpo es idéntico (huella guardada con la clave). Un vigilante de pagos, único y activo en cualquier pantalla, sondea cada 1 s los primeros 15 s y cada 3 s después, y cierra el pago una sola vez. Lo lento se mide con el reloj local desde que el API respondió.

### Resiliencia

| Escenario                           | Qué pasa                                                                                                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recargar en cualquier paso          | La URL dice dónde estás y el progreso guardado aporta los datos. En `/pago/{id}` el estado sale del API por id                                                                   |
| Doble clic en «Pagar»               | El botón se desactiva y `payOrder` no corre dos veces; dos peticiones llevarían la misma clave                                                                                   |
| Se cae la red al pagar              | El reintento envía la misma petición con la misma clave; si el backend ya la había creado, responde la misma transacción                                                         |
| Recargar o cerrar mientras se envía | Al volver, la SPA reenvía sola la petición sin respuesta, con su clave, y lleva al estado del pago                                                                               |
| Salir con un pago en curso          | El vigilante lo retoma. «Mi pedido» muestra un punto, el carrito muestra la referencia y no se puede pagar otra vez hasta que se resuelva. Al resolverse aparece un aviso de 9 s |
| Pago lento (15 s en `PENDING`)      | «Tu pago sigue en proceso», con salidas a Mi pedido y a la tienda; el pago sigue en segundo plano                                                                                |
| Stock o precio cambiaron            | `OUT_OF_STOCK` ajusta el carrito y explica; `AMOUNT_MISMATCH` muestra el total nuevo. Nunca se cobra un total que la persona no vio                                              |
| El catálogo no carga                | «No pudimos cargar los cafés.» con «Reintentar»; el carrito sigue guardado                                                                                                       |
| Error de render                     | `CrashScreen` con botón para recargar; lo guardado no se pierde                                                                                                                  |

Qué se guarda en `localStorage` y por cuánto tiempo:

| Clave                      | Qué guarda                                                                                               | Vence                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `ladera-store:progress:v1` | Carrito, checkout (entrega, tarjeta enmascarada, intento de pago), pago en curso y consulta de Mi pedido | A las 24 h todo menos el carrito, que no tiene datos personales. La tarjeta, con el vencimiento de su token |
| `ladera-store:delivery:v1` | Datos de entrega, solo si la persona marcó «Recordar mis datos de entrega en este dispositivo»           | No vence; «Olvidarlos» la borra                                                                             |
| `ladera-store:fake-db:v1`  | La base del API falso, solo en modo `fake`                                                               | No vence                                                                                                    |

Lo guardado se valida con Zod al arrancar; si está corrupto, se descarta y la app arranca limpia. Si el almacenamiento falla (modo privado o lleno), el flujo sigue en memoria.

### Accesibilidad

Foco atrapado en los diálogos, Escape para cerrar, foco al primer error de un formulario, `aria-live` en avisos y resultados, y la página de fondo `inert` mientras hay un _overlay_. Fechas en `America/Bogota` sin importar la zona del navegador.

## Infraestructura y despliegue

| Pila                                          | Contenido                                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `ladera-store-bootstrap` (una vez por cuenta) | Proveedor OIDC de GitHub, rol de despliegue y presupuesto                                                           |
| `ladera-store-<etapa>-data`                   | La tabla de DynamoDB, retenida al borrar la pila                                                                    |
| `ladera-store-<etapa>-api`                    | Funciones `api`, `reconcile` y `seed`, programador cada 5 minutos, API HTTP con límites de tasa, alarmas y tema SNS |
| `ladera-store-<etapa>-web`                    | Bucket privado, OAC, función de enlaces profundos, políticas de cabeceras y distribución de CloudFront              |

- **Dominios propios**: `https://ladera-store.online` (la tienda), `https://www.ladera-store.online` (`301` a la anterior) y `https://api.ladera-store.online/api/v1/…` (el API, por una distribución propia). Certificados de ACM validados por DNS en Route 53. Sin dominio configurado, todo funciona con los dominios `*.cloudfront.net`.
- **Enlaces profundos sin romper el API**: una función de CloudFront en `viewer-request`, solo en el comportamiento por defecto, reescribe a `/index.html` lo que no tiene extensión. No hay respuestas de error personalizadas, que habrían convertido un `404` del API en HTML. Por eso ninguna ruta de la SPA termina en un segmento con punto.
- **Alarmas** (SNS por correo): `pending-unresolved` (pendientes sin resolver unos 30 minutos), `pending-lookup-alerts` (alertas del barrido sobre pendientes sin cobro registrado), `reconcile-heartbeat` (el barrido dejó de reportar; sin datos cuenta como alarma), `paid-without-stock`, `api-5xx` y `api-throttles`.
- **Costo**: menos de US$2 al mes en `dev` con uso de demo, más US$0,50 de la zona DNS; presupuesto de US$5 con aviso por correo.

### CI y despliegue

| Flujo        | Cuándo                                                                                  | Qué hace                                                                                                                                                                                                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`     | Pull requests y pushes a `main`                                                         | `check:names`, `format:check`, `lint`, `typecheck`, `depcruise` del API, `test:cov` (umbral de 80 %) y `cdk synth` de `bootstrap` y de `dev` con paquetes de mentira                                                                                                                        |
| `deploy.yml` | CI en verde en `main` si la variable `AUTO_DEPLOY` es `true`, o manual (`dev` o `prod`) | Empaqueta las tres funciones con esbuild, construye la SPA, asume el rol por OIDC, corre `cdk deploy --all`, publica con `aws s3 sync` (los archivos con huella de `assets/` con caché de un año; lo demás, `no-cache`), sube `openapi.json`, invalida CloudFront y corre la prueba de humo |

La prueba de humo (`npm run smoke -w infra`) verifica, entre otras cosas, que un `404` del API siga siendo JSON, que un enlace profundo sirva la SPA, que las cabeceras de seguridad estén presentes y que llamar al API sin pasar por CloudFront dé `403`. Nunca imprime cuerpos ni valores de cabeceras.

El runbook de lo que se hace a mano una sola vez (cuenta, perfil, `cdk bootstrap`, parámetros de SSM, entorno de GitHub) está en [`docs/specs/infra-design.md`](docs/specs/infra-design.md). La pasarela siempre está en modo sandbox, también en `prod`.

**Reiniciar la demo.** El stock es bajo a propósito y no hay reposición automática. Antes de compartir el enlace:

```sh
npm run ops:reset-demo -w apps/api -- --stage dev --purge
```

Devuelve el catálogo a los datos de siembra y, con `--purge`, borra transacciones, entregas y clientes. Se niega a correr si hay transacciones `PENDING` (`--force` lo salta) y pide confirmación escribiendo el nombre de la etapa.

## Pruebas

| Nivel                       | Qué prueba                                                                                               | Cómo                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Dominio (API)               | Entidades, objetos de valor, `Money`, `Result`, máquina de estados                                       | Unitarias puras                                                                 |
| Casos de uso (API)          | Cada camino de éxito y de error                                                                          | Adaptadores en memoria, doble de la pasarela y reloj fijo; sin mocks de módulos |
| Contratos de puertos (API)  | Cada repositorio y la unidad de trabajo se comportan igual en memoria y en DynamoDB                      | La misma batería contra los dos                                                 |
| Pasarela (API)              | Peticiones, validación de respuestas, tiempos límite y firmas                                            | Servidor HTTP local que la imita; vectores conocidos                            |
| HTTP y Lambda (API)         | Rutas, validaciones, errores, idempotencia, webhook y handlers                                           | La aplicación de Nest completa en memoria; eventos de ejemplo                   |
| Arquitectura (API)          | Reglas de capas y módulos                                                                                | `dependency-cruiser`                                                            |
| Dominio y adaptadores (web) | Carrito, tarjeta, dinero, huella; HTTP del API y de la pasarela                                          | Unitarias; `fetch` inyectado con `Response` reales                              |
| Store y componentes (web)   | Slices, `payOrder`, vigilante, persistencia; cada componente                                             | Store real con puertos simulados; React Testing Library                         |
| Integración (web)           | Flujo aprobado y rechazado, compra directa, recargas, pago lento, doble clic, caída de red, enlace viejo | `createMemoryRouter` con las rutas reales y los dobles                          |
| Infraestructura             | Plantillas sintetizadas, permisos exactos y la función de enlaces profundos                              | Aserciones de CDK; la función se prueba en Node con `vm`                        |

Jest 30 con `@swc/jest` en los tres workspaces. La SPA usa el modo CommonJS de Jest (el de ESM sigue siendo experimental) con `jest-fixed-jsdom`.

```sh
npm test                          # pruebas de la guardia de nombres y de cada workspace
npm run test:cov                  # lo mismo, con cobertura y umbral de 80 %
npm run test:cov -w apps/api      # solo el backend (el informe queda en apps/api/coverage)
npm run test:cov -w apps/web      # solo el frontend (apps/web/coverage)
npm run depcruise -w apps/api     # reglas de arquitectura
npm run verify                    # nombres, formato, lint, tipos, cobertura, arquitectura y build de la SPA
```

## Desarrollo local

Requisitos: Node 24 (ver `.nvmrc`) y npm. Es un monorepo de npm workspaces.

```sh
npm ci
npm run dev -w apps/api     # http://localhost:3000, todo en memoria con el doble de la pasarela; Swagger UI en /api/docs
npm run dev -w apps/web     # Vite; reenvía /api a localhost:3000
```

No hace falta AWS, llaves ni variables de entorno para el modo local.

| Modo                                             | `VITE_STORE_API` | `VITE_PAYMENT_GATEWAY` |
| ------------------------------------------------ | ---------------- | ---------------------- |
| Solo frontend (por defecto en desarrollo)        | `fake`           | `fake`                 |
| API local en memoria con el doble de la pasarela | `http`           | `fake`                 |
| Despliegue (único modo admitido en `production`) | `http`           | `http`                 |

Variables de entorno (solo nombres; los valores salen de `.env.local` en la SPA y de `.env` en el API, ambos fuera de git, o de la configuración de despliegue). Para la SPA hay una plantilla en `apps/web/.env.example`.

| Dónde | Variables                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SPA   | `VITE_STORE_API`, `VITE_API_BASE_URL`, `VITE_PAYMENT_GATEWAY`, `VITE_PAYMENT_GATEWAY_BASE_URL`, `VITE_PAYMENT_GATEWAY_PUBLIC_KEY`                                                                                                                                                                                                                                                                                                          |
| API   | `STAGE`, `ADAPTERS`, `TABLE_NAME`, `PAYMENT_GATEWAY_MODE`, `PAYMENT_GATEWAY_BASE_URL`, `PAYMENT_GATEWAY_PUBLIC_KEY`, `PAYMENT_GATEWAY_ENVIRONMENT`, `PAYMENT_GATEWAY_SECRETS_SOURCE`, `PAYMENT_GATEWAY_PRIVATE_KEY_PARAM`, `PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM`, `PAYMENT_GATEWAY_EVENTS_SECRET_PARAM`, `ORIGIN_VERIFY_SECRET_PARAM` (validadas con Zod al arrancar; las de `*_PARAM` son nombres de parámetros de SSM, nunca valores) |
| CDK   | `DEPLOY_TARGET`, `AWS_ACCOUNT_ID`, `ALERT_EMAIL`, `GITHUB_REPOSITORY`, `DEPLOY_ENVIRONMENTS`, `MONTHLY_BUDGET_USD`, `PAYMENT_GATEWAY_BASE_URL`, `LAMBDA_ASSETS_DIR`, `DOMAIN_NAME`, `HOSTED_ZONE_ID`                                                                                                                                                                                                                                       |

`npm run build -w apps/web` (modo `production`) falla si falta una variable, si la URL de la pasarela no es `https` y no termina en `/v1`, si la llave no es una llave pública de sandbox o si algún adaptador es `fake`. El error nombra la variable, nunca su valor.

Comandos útiles:

```sh
npm run verify          # nombres, formato, lint, tipos, cobertura, arquitectura y build de la SPA
npm run check:names     # guardia de nombres
npm run lint && npm run format:check && npm run typecheck
npm run bundle -w apps/api   # empaqueta api, reconcile y seed con esbuild
npm run build -w apps/web    # SPA en apps/web/dist (modo production: exige las variables de la pasarela)
npm run build:ci -w apps/web # build con dobles, como el del CI
```

`npm install` activa el gancho `pre-push` de `.githooks/`, que bloquea el push si la guardia de nombres falla.

## Estructura del proyecto

```
ladera-store/
  apps/
    api/                     NestJS 12 sobre Fastify
      src/
        modules/             catalog · checkout · payments (domain, application, adapters)
        shared/              Result, Money, puertos comunes, config, cliente de DynamoDB
        composition/         construcción de adaptadores y conexión de puertos
        entrypoints/         handlers de Lambda y comando de reinicio de la demo
      openapi.json           contrato del API
    web/                     SPA con Vite
      src/                   domain · ports · adapters · store · ui · app · config
      test/                  espejo de src/
  infra/                     AWS CDK
    src/                     stacks · constructs · edge (CSP y función de enlaces profundos) · ops
  docs/
    specs/                   diseño del backend, del frontend y de la infraestructura
    postman/                 colección de Postman
  scripts/                   guardia de nombres y ejecutor de scripts por workspace
  .github/workflows/         ci.yml · deploy.yml
  .githooks/                 ganchos de git versionados
```

## Decisiones de diseño

El porqué completo de cada una está en [`backend-design.md`](docs/specs/backend-design.md), [`frontend-design.md`](docs/specs/frontend-design.md) e [`infra-design.md`](docs/specs/infra-design.md).

- **DynamoDB con Lambda, no PostgreSQL con contenedores.** Sin VPC ni NAT, costo casi cero, y un `TransactWriteItems` da la atomicidad que pide apartar stock y crear la transacción a la vez. El costo es un diseño de tabla única, que este README explica.
- **Tres módulos con una unidad de trabajo compartida, no una saga.** Los repositorios preparan escrituras y la unidad de trabajo las confirma juntas. Una saga dejaría estados huérfanos si la función muere entre pasos.
- **Nest en el borde, núcleo cableado a mano.** El dominio no depende del framework y un cableado incompleto falla al compilar, no al arrancar.
- **`Result` propio.** Unas 120 líneas con pruebas: el núcleo no importa librerías y los errores esperados quedan tipados en cada caso de uso.
- **Zod en todos los bordes, con un _pipe_ explícito por parámetro.** Se descartó `nestjs-zod` porque su última versión no soporta Nest 12. Nada depende de los metadatos de los decoradores, que esbuild no genera.
- **Cotización en el backend y `expectedTotalInCents`.** La SPA nunca decide el monto.
- **Tres vías de confirmación y nunca liberar el stock de un pago sin confirmar.** Un webhook perdido no deja un pago cobrado como fallido.
- **`closedBy` y «el aviso de la pasarela gana».** Un `APPROVED` tardío reabre un cierre decidido por la tienda; si no hay stock, entrega en `ON_HOLD` y alarma, no un pago marcado como fallido.
- **Referencias aleatorias, consulta del pedido por `POST` y correo enmascarado.** Evitan la enumeración y que el correo quede en los logs de acceso.
- **Un solo origen detrás de CloudFront con cabecera secreta hacia el API.** Sin CORS, con cabeceras y límites que siempre aplican. El secreto va en un parámetro `String` de SSM porque CloudFront no puede recibir un `SecureString`.
- **Función de CloudFront para los enlaces profundos, sin respuestas de error personalizadas.** Evita que un `404` del API se vuelva una página HTML.
- **`payOrder` como _thunk_ sin argumentos y clave de idempotencia ligada a la huella del cuerpo.** La tarjeta no queda en Redux y una caída a mitad de la petición nunca termina en dos transacciones.
- **Secretos en SSM Parameter Store, no en Secrets Manager.** Gratis a esta escala y sin variables de entorno con valores.
- **OIDC con `sub` exacto en lugar de llaves de larga vida.** Un rol que solo asume el entorno `dev` desde `main`.
- **Fastify dentro de Nest, por el arranque en frío** (meta: menos de 1,5 s).
- **Sin webhook registrado en el sandbox compartido.** La tienda no depende de él para quedar en un estado correcto.
