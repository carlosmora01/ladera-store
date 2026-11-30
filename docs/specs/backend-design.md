# Backend de Ladera Store: diseño

Estado: borrador para revisión · 29 de noviembre de 2026

## Intención

Ladera Store es una tienda de cafés de un solo lote de Medellín: catálogo con stock, carrito o compra directa,
pago con tarjeta a través del sandbox de una pasarela de pagos, entrega asignada al cliente y consulta del
pedido sin cuenta. Este documento describe el backend que la sostiene.

El backend tiene que hacer bien tres cosas que un evaluador va a mirar de cerca:

1. **Cobrar exactamente lo que la persona vio**, ni un peso más, y nunca dos veces aunque la red falle o el
   botón se pulse dos veces.
2. **No vender una bolsa que no existe**, aunque dos personas paguen la última al mismo tiempo.
3. **Quedar en un estado correcto pase lo que pase con la pasarela**: aprueba, rechaza, tarda, se cae o
   avisa dos veces.

Y tiene que mostrarlo con una arquitectura que se lea sola: hexagonal, con los casos de uso en _Railway
Oriented Programming_ (ROP), probada por encima del 80 % y desplegada en AWS.

## Metas

- API en NestJS (TypeScript) sobre AWS Lambda, con DynamoDB como base de datos.
- Recursos de stock (productos), transacciones, clientes y entregas, con el flujo completo del enunciado:
  transacción en `PENDING` → cobro en la pasarela → resultado → entrega asignada → stock actualizado.
- Arquitectura hexagonal por módulos; casos de uso que devuelven `Result` en vez de lanzar errores.
- Datos semilla de los seis cafés del catálogo; no hay endpoint para crear productos.
- Documentación OpenAPI (Swagger) generada del código y publicada.
- Pruebas con Jest, más de 80 % de cobertura (meta: 90 %), y la arquitectura verificada por una herramienta.

## No metas

- Cuentas de usuario, inicio de sesión o panel de administración.
- Reembolsos iniciados por la tienda, envíos reales o seguimiento de transportadora (la entrega nace en
  `PREPARING` y ahí se queda).
- Correos o notificaciones a clientes (ver «Notificaciones»).
- Otros medios de pago distintos de tarjeta.

## Anti-metas

Cosas que harían fracasar el backend aunque «funcione»:

- Cobrar un total distinto al que vio la persona, o cobrar dos veces el mismo pedido.
- Vender más bolsas de las que hay (stock negativo o una venta aprobada sin stock).
- Marcar como fallido un pago que la pasarela sí cobró, o liberar su stock.
- Que el número de tarjeta, el CVC o las llaves de la pasarela pasen por el backend, los logs o el repo.
- Que el nombre de la empresa que hace la prueba aparezca en cualquier parte del repositorio.
- Lógica de negocio en controladores o adaptadores.

## Restricciones

Del enunciado:

- NestJS, TypeScript; nada de otros frameworks de backend.
- Lógica de negocio fuera de la capa de rutas; arquitectura hexagonal con puertos y adaptadores; ROP en los
  casos de uso.
- Base de datos sembrada con productos de prueba.
- Jest con más de 80 % de cobertura; resultados en el README.
- Despliegue en AWS; URL de Swagger o colección de Postman en el README; modelo de datos en el README.
- La pasarela siempre en modo sandbox. Sus llaves nunca en el repositorio ni en el frontend (salvo la
  pública, que está hecha para el navegador).
- Repositorio público sin el nombre de la empresa.

Del proyecto:

- Monorepo `ladera-store`: `apps/api` (este backend), `apps/web` (la SPA) e `infra` (CDK).
- Node 24 en local y en Lambda. Región `us-east-1`.
- La cuenta de AWS es nueva: su cuota inicial de ejecuciones concurrentes de Lambda es baja y no admite
  concurrencia reservada; el diseño no depende de ella.
- El frontend tokeniza la tarjeta directamente con la pasarela (llave pública). El backend solo recibe el
  token, nunca el número ni el CVC.

Interpretación del enunciado: «la API debe tener stock, transacciones, clientes y entregas, con distintos
tipos de petición» se cumple con esas cuatro entidades en el modelo y endpoints `GET` y `POST` sobre ellas
(productos, cotización, transacciones, consulta del pedido, webhook). Clientes y entregas no tienen
endpoints propios: nacen y se leen con la transacción, que es como los usa el negocio.

## Enfoques considerados

### Datos y ejecución

| Enfoque | A favor | En contra |
|---|---|---|
| **DynamoDB + Lambda** (elegido) | Sin VPC ni NAT; costo casi cero; una escritura transaccional (`TransactWriteItems`) aparta el stock de varios cafés, crea la transacción, su referencia, el cliente y la clave de idempotencia, o no hace nada | Diseño de tabla única menos familiar para quien evalúa (el README explica los accesos); arranque en frío de Nest |
| PostgreSQL (RDS) + ECS Fargate | Modelo relacional que se lee de un vistazo; `UPDATE … WHERE stock >= n` en una transacción SQL | RDS y Fargate cobran por hora; una Lambda en VPC necesitaría NAT (~US$32/mes) para llamar a la pasarela |

Lo eligió Carlos (29-nov).

### Fronteras entre módulos

Apartar el stock (de los productos) y crear la transacción tienen que ser **una sola escritura atómica**.

| Enfoque | A favor | En contra |
|---|---|---|
| Un solo módulo para todo | Lo más simple | Catálogo, pagos y transacciones mezclados; el vocabulario de la pasarela se filtraría al negocio |
| **Tres módulos y una unidad de trabajo compartida** (elegido) | Cada módulo es dueño de sus datos y no importa a otro; los repositorios _preparan_ escrituras y la unidad de trabajo las confirma todas en un `TransactWriteItems` | Una pieza más (la unidad de trabajo), con su contrato y sus pruebas |
| Saga con compensación (apartar, crear, liberar si falla) | Módulos totalmente independientes | Estados intermedios huérfanos si la función muere entre pasos; más casos que probar; DynamoDB ya da atomicidad gratis |

### Cómo usar Nest

| Enfoque | A favor | En contra |
|---|---|---|
| Inyección de Nest en todo (`@Injectable` en casos de uso) | Lo más común en tutoriales | El núcleo dependería del framework; los errores de cableado aparecen al arrancar, no al compilar |
| **Nest en el borde, núcleo cableado a mano** (elegido) | Dominio y aplicación sin decoradores ni imports de Nest; el cableado es TypeScript que no compila si falta algo; Nest hace lo que hace bien (rutas, validación, filtros, Swagger, ciclo de vida) | Hay que explicar el patrón (este documento y el README) |

### ROP

Un `Result<T, E>` propio (unas 120 líneas con pruebas) en vez de una librería: el núcleo no importa
librerías, y escribirlo deja ver que se entiende el patrón. Ver «Casos de uso y errores».

### Validación en el borde

Zod en todos los bordes: peticiones HTTP, avisos de la pasarela, respuestas de la pasarela, variables de
entorno e ítems leídos de DynamoDB. En HTTP, con un pipe propio explícito por parámetro
(`new ZodValidationPipe(schema)`), y el documento OpenAPI a partir del JSON Schema nativo de Zod 4
(`z.toJSONSchema`). Se descartó `nestjs-zod` porque su última versión no soporta Nest 12. De paso, nada
depende de los metadatos de los decoradores, que esbuild no genera.

### Confirmación del pago

La pasarela recomienda webhooks, el frontend ya no puede consultarla directamente, y un webhook fallido se
reintenta solo tres veces en 24 horas (a los 30 min, 3 h y 24 h). Se usan tres vías, todas idempotentes:

1. **Webhook** (`transaction.updated`): la vía principal.
2. **Consulta al leer**: si el frontend pide una transacción `PENDING` y hace más de 5 s que nadie le
   pregunta a la pasarela, el backend le pregunta y aplica lo que responda. Sirve en desarrollo local, donde
   no llegan webhooks, y cubre un webhook lento.
3. **Barrido programado** cada 5 minutos: las transacciones `PENDING` de más de 2 minutos se consultan a la
   pasarela. Cubre el caso en que nadie mira y el webhook falló.

## Arquitectura

### El repositorio

```
ladera-store/
  apps/
    api/            este backend (NestJS)
    web/            la SPA (React + Redux Toolkit)
  infra/            CDK en TypeScript: tabla, funciones, API, CloudFront, programación
  docs/
    specs/          diseños
    plans/          planes de implementación
  scripts/          comprobaciones del repositorio (p. ej. la de nombres prohibidos)
  .github/workflows/
  package.json      npm workspaces: apps/*, infra
```

El contrato entre `web` y `api` es el documento OpenAPI que genera el backend
(`apps/api/openapi.json`, versionado). El frontend genera sus tipos a partir de él; el CI falla si el
documento no corresponde al código. No hay paquete de código compartido entre las dos aplicaciones.

### Capas

Cada módulo es hexagonal. Los nombres de las capas son los habituales en puertos y adaptadores:

| Capa | Qué es | Puede importar |
|---|---|---|
| `domain/` | Entidades, objetos de valor, reglas, constantes y errores del negocio | Solo `shared/domain` |
| `application/ports/` | Interfaces de lo que el caso de uso necesita del exterior (puertos de salida) | `domain`, `shared/domain`, `shared/application` |
| `application/use-cases/` | Un caso de uso por archivo: una clase con `execute`, que devuelve `Result` | Lo anterior |
| `application/views/` | Lo que un caso de uso devuelve: datos planos, sin entidades | `domain` |
| `adapters/in/` | Adaptadores de entrada: controladores HTTP, el webhook y sus DTOs | `application`, `shared` (no `domain` directamente, salvo tipos) |
| `adapters/out/` | Adaptadores de salida: implementan puertos (DynamoDB, memoria, la pasarela) y sus _mappers_ | `application/ports`, `domain`, `shared` |
| `<módulo>.wiring.ts` | El cableado del módulo en TypeScript plano: qué adaptador va en cada puerto y qué casos de uso existen | Todo el módulo |
| `<módulo>.module.ts` | El módulo de Nest: declara sus controladores | `adapters/in`, la composición |

`shared/` tiene las mismas capas para lo que usan varios módulos. Además existe
`shared/infrastructure/`, que es la plomería que **no** implementa un puerto: lectura y validación de la
configuración, el cliente de DynamoDB y el arranque de Nest. Los _handlers_ de Lambda y el comando de
operación viven en `src/entrypoints/`: arman la composición, y `shared` nunca importa hacia arriba.

Reglas (las comprueba `dependency-cruiser` en el CI; romper una no se negocia, se rediseña):

1. `domain` y `application` no importan nada de fuera: ni Nest, ni el SDK de AWS, ni Zod, ni `node:*`.
2. Un módulo no importa a otro. Lo que necesita de otro lo declara como puerto y la composición lo conecta.
3. Solo `src/composition/` importa los `*.wiring.ts`; solo `app.module.ts` importa los `*.module.ts`.
4. No existen carpetas `utils`, `helpers` ni `common`: cada archivo dice su papel con el sufijo de su
   nombre. Ningún archivo pasa de 300 líneas.
5. Los decoradores de Nest solo aparecen en `adapters/in`, en los `*.module.ts` y en
   `shared/infrastructure`.

Dónde va cada cosa:

Cada archivo tiene una sola clase de cosa. La clase (entidad, caso de uso, controlador, adaptador) va sola en
su archivo; lo que la acompaña va al lado, con el mismo nombre y el sufijo de su papel.

| Qué | Dónde | Nombre |
|---|---|---|
| Entidad o agregado, solo la clase | `domain/` | `transaction.entity.ts` |
| Objeto de valor, solo la clase o su fábrica | `domain/` | `shipping-address.value-object.ts` |
| Error de negocio (tipos y constructores) | `domain/` | `checkout.errors.ts` |
| Puerto (contrato: solo tipos) | `application/ports/` | `transaction-repository.port.ts` |
| Caso de uso, solo la clase | `application/use-cases/` | `place-order.use-case.ts` |
| Vista: la función `to…View` y sus tipos | `application/views/` | `transaction.view.ts`, `transaction.view.types.ts` |
| Controlador, solo la clase, y sus DTOs | `adapters/in/http/` | `transactions.controller.ts`, `order.dto.ts` |
| Repositorio real y su doble en memoria | `adapters/out/persistence/` | `dynamo-transaction.repository.ts`, `in-memory-transaction.repository.ts` |
| Llaves y prefijos de DynamoDB del módulo | `adapters/out/persistence/` | `checkout.keys.ts` |
| Tipos (entrada, salida, dependencias, estado) | al lado de quien los usa | `place-order.types.ts`, `transaction.types.ts`, `checkout.wiring.types.ts` |
| Constantes del módulo / de un solo archivo | `domain/` o la capa que las usa / al lado | `checkout.constants.ts` / `place-order.constants.ts` |
| Funciones puras, por su papel | al lado de quien las usa | `*.mapper.ts` (traducir formas), `*.rules.ts` y `*.policy.ts` (decisiones), `*.ordering.ts`, `*.format.ts`, `*.parser.ts`, `*.guards.ts`, `*.cast.ts` |
| Esquemas de Zod | al lado de quien los usa | `transaction-item.schemas.ts`, `gateway-transaction.schemas.ts` |
| Configuración (tabla, URLs, tiempos límite) | `shared/infrastructure/config/` | nunca como constante |

No hay «helpers» ni barriles (`index.ts`): cada función vive en un archivo que dice su papel.

### Módulos

```
                 ┌──────────────── composición (src/composition) ────────────────┐
                 │  construye adaptadores (memoria o AWS) y conecta los puertos  │
                 └──────┬──────────────────────┬──────────────────────┬──────────┘
                        │                      │                      │
              ┌─────────▼────────┐   ┌─────────▼──────────┐  ┌────────▼─────────┐
              │ catalog          │   │ checkout           │  │ payments         │
              │ productos, stock │◀──│ cotizar, pagar,    │──▶ la pasarela:     │
              │                  │   │ transacciones,     │  │ cobrar, consultar│
              │                  │   │ clientes, entregas │◀─│ y su webhook     │
              └──────────────────┘   └────────────────────┘  └──────────────────┘
                 flechas = puertos que declara el de la izquierda y la composición conecta
```

- **`catalog`**: el agregado `Product` (datos del lote, precio y stock). Casos de uso: `ListProducts`,
  `GetProduct` y `RestockCatalog` (solo lo usa el comando de operación). Ofrece a `checkout` dos capacidades por puerto: leer productos para cotizar y _preparar_
  la reserva o la liberación de stock dentro de una unidad de trabajo. Las reglas de stock (cantidad
  positiva, no apartar más de lo que hay) viven en `Product`; la condición de la escritura las hace
  cumplir frente a la concurrencia.
- **`checkout`**: el agregado `Transaction` y sus compañeros `Customer` y `Delivery` (cambian juntos y se
  escriben en la misma transacción, así que son un módulo). Casos de uso: `QuoteOrder`, `PlaceOrder`,
  `GetTransaction`, `LookUpTransaction`, `SettleTransaction`, `ReconcilePendingTransactions`.
  Sus reglas (`checkout.constants.ts`, los mismos valores del mockup):

  | Regla | Valor |
  |---|---|
  | Tarifa base, una vez por pedido | 2.900 COP |
  | Envío, una vez por pedido sin importar cuántas bolsas | 9.000 COP |
  | Bolsas por café | de 1 a 5 (`MAX_BAGS_PER_COFFEE`) |
  | Cafés distintos por pedido | de 1 a 6 |
  | Cuotas | de 1 a 36 |
  | Ventana de entrega | de 2 a 4 días hábiles después de aprobado; hábil = lunes a viernes, sin festivos |
- **`payments`**: la capa anticorrupción de la pasarela. Es el único lugar que conoce su vocabulario
  (centavos, firma de integridad, tokens de aceptación, estados, eventos). Casos de uso: `ChargeCard`,
  `FetchCharge`, `HandleGatewayEvent` y `GetAcceptanceTerms`. `checkout` lo usa por su puerto `PaymentGateway`, y el webhook le
  pasa los resultados a `checkout` por el puerto `PaymentResults`, que responde `{ found }`: la composición lo
  implementa con `SettleTransaction` y traduce `TRANSACTION_NOT_FOUND` a `found: false`.

La composición es TypeScript plano (`composition/container.ts`), al estilo de un _composition root_: crea
los adaptadores compartidos, llama al `*.wiring.ts` de cada módulo y conecta los puertos entre módulos con
funciones pequeñas que satisfacen la forma del puerto (tipado estructural, sin importar un módulo desde
otro). Un módulo global de Nest (`composition.module.ts`) expone los casos de uso con _tokens_ para que los
controladores los reciban. Nest no construye el núcleo: solo lo entrega a los bordes.

### Árbol de `apps/api/src`

Solo los archivos principales; al lado de cada uno van sus `*.types.ts`, `*.constants.ts` y archivos de papel.

```
src/
  modules/
    catalog/
      domain/              product.entity.ts · catalog.errors.ts
      application/
        ports/             product-repository.port.ts
        use-cases/         list-products.use-case.ts · get-product.use-case.ts
                           restock-catalog.use-case.ts
        views/             product.view.ts
      adapters/
        in/http/           products.controller.ts · product.dto.ts
        out/persistence/   dynamo-product.repository.ts · in-memory-product.repository.ts
                           product.item-mapper.ts · catalog.keys.ts · catalog.seed.ts
      catalog.wiring.ts
      catalog.module.ts
    checkout/
      domain/              transaction.entity.ts · delivery.entity.ts
                           order-line.value-object.ts · shipping-address.value-object.ts
                           reference.value-object.ts · quote.value-object.ts
                           checkout.constants.ts · checkout.errors.ts
      application/
        ports/             transaction-repository.port.ts · customer-repository.port.ts
                           product-catalog.port.ts · stock-reservations.port.ts
                           payment-gateway.port.ts · reference-generator.port.ts
        use-cases/         quote-order · place-order · get-transaction · look-up-transaction
                           settle-transaction · reconcile-pending-transactions   (.use-case.ts)
        views/             quote.view.ts · transaction.view.ts
      adapters/
        in/http/           checkout.controller.ts · transactions.controller.ts · *.dto.ts
        out/persistence/   dynamo-transaction.repository.ts · in-memory-transaction.repository.ts
                           dynamo-customer.repository.ts · in-memory-customer.repository.ts
                           transaction.item-mapper.ts · customer.item-mapper.ts · checkout.keys.ts
        out/references/    random-reference.generator.ts
      checkout.wiring.ts
      checkout.module.ts
    payments/
      domain/              charge.value-object.ts · gateway-event.entity.ts
                           charge-status.mapping.ts · payments.errors.ts
      application/
        ports/             gateway-api.port.ts · gateway-secrets.port.ts · payment-results.port.ts
        use-cases/         charge-card · fetch-charge · handle-gateway-event   (.use-case.ts)
      adapters/
        in/http/           gateway-webhook.controller.ts
        out/gateway/       http-gateway.api.ts · fake-gateway.api.ts · gateway-transaction.mapper.ts
        out/secrets/       ssm-gateway.secrets.ts · env-gateway.secrets.ts
      payments.wiring.ts
      payments.module.ts
  shared/
    domain/                result.ts · domain-error.ts · money.value-object.ts
    application/ports/     clock.port.ts · id-generator.port.ts · logger.port.ts · hasher.port.ts
                           unit-of-work.port.ts
    adapters/
      in/http/             domain-error.filter.ts · result.response.ts · zod-validation.pipe.ts
                           health.controller.ts
      out/                 system.clock.ts · uuid-v7.generator.ts · json.logger.ts · node.hasher.ts
                           dynamo.unit-of-work.ts · in-memory.unit-of-work.ts
    infrastructure/
      config/              app-config.schema.ts · load-app-config.ts
      dynamodb/            dynamo.client.ts · table.ts
      nest/                create-nest-app.ts      (pipes, filtros, Swagger: lo usan local y Lambda)
  entrypoints/             puntos de entrada fuera de HTTP local: arman la composición
    lambda/                api.handler.ts · reconcile.handler.ts · seed.handler.ts
    cli/                   reset-demo.command.ts · dynamo-demo.purger.ts
  composition/
    container.ts           construye todo; modo memory o aws según la configuración
    composition.module.ts
    tokens.ts
  app.module.ts
  main.ts                  servidor local (npm run dev)
```

## Casos de uso y errores (ROP)

### `Result`

`shared/domain/result.ts` define `Result<T, E> = Ok<T> | Err<E>` y `AsyncResult<T, E>`, un envoltorio de
`Promise<Result<T, E>>` con `map`, `mapErr`, `andThen` (encadenar algo que también puede fallar), `tap` y
`match`. Un caso de uso se lee como una vía de tren: cada paso corre solo si el anterior salió bien, y el
primer error recorre el resto sin ejecutarlo.

```ts
execute(input: PlaceOrderInput): AsyncResult<PlaceOrderOutcome, PlaceOrderError> {
  return this.quoteOrder(input.items)                                   // productos y precios
    .andThen((quote) => ensureExpectedTotal(quote, input.expectedTotal)) // ¿es lo que vio?
    .andThen((quote) => Transaction.place({ ...input, quote, ...this.now() })) // reglas del dominio
    .andThen((transaction) => this.reserveAndCreate(transaction, input))  // una escritura atómica
    .andThen((placed) => this.charge(placed, input.payment))              // la pasarela
    .map(toPlaceOrderOutcome);
}
```

### Dos clases de fallas

- **Errores esperados del negocio** viajan como valores en el carril de error: un café agotado, un total
  que cambió, una clave de idempotencia reutilizada, una transacción que no existe. Son objetos con `code`
  estable (el contrato con el cliente), `kind` (`validation`, `not_found`, `conflict`, `unprocessable`,
  `unauthorized`) y `details`. Cada caso de uso declara su unión de errores, así que el compilador sabe todo lo que puede
  salir mal.
- **Fallas de infraestructura** (DynamoDB caído, un error de programación) no son parte del negocio:
  lanzan una excepción que sube hasta el filtro global, que responde `500` o `503` con un código genérico y
  registra el detalle.

Los puertos siguen la misma regla: un repositorio devuelve `Result` cuando el fallo es parte del negocio
(una condición de escritura que no se cumplió) y lanza cuando es infraestructura.

### De `Result` a HTTP, en un solo lugar

El controlador entrega el `Result` a `result.response.ts`: si es `Ok`, responde con el estado de la ruta;
si es `Err`, el filtro traduce el `kind` (`validation` → 400, `unauthorized` → 401, `not_found` → 404,
`conflict` → 409, `unprocessable` → 422). Ningún controlador arma respuestas de error a mano.

Forma de todo error:

```json
{ "error": { "code": "OUT_OF_STOCK", "message": "Some coffees do not have enough bags.",
             "details": { "shortages": [{ "productId": "geisha-narino", "available": 1 }] },
             "requestId": "c0a8…" } }
```

Los mensajes del API van en inglés para desarrolladores; la SPA muestra su propio texto según el `code`.

## Modelo de datos

Una tabla, `ladera-store-<etapa>`, en modo bajo demanda, con recuperación a un punto en el tiempo, TTL sobre
`expiresAt` y retención al borrar la pila. Llaves genéricas `PK` y `SK`, y un índice disperso `GSI1`.

Cada ítem lleva `entityType` con su tipo (`Product`, `Transaction`, `Delivery`, `Customer`, `Reference`, `Charge`,
`Idempotency`); cada escritura lo pone y cada lectura lo valida.

| Entidad | `PK` | `SK` | Contenido |
|---|---|---|---|
| Producto | `PRODUCT` | `<productId>` | nombre, origen, proceso, altura, notas, presentación, lote, tamaño del lote, `stock`, `priceInCents`, foto (`image`: `/products/<productId>.webp`), `version` |
| Transacción | `TRANSACTION#<id>` | `TRANSACTION` | `reference`, `status`, líneas (con precio unitario congelado), montos, cliente (id, nombre, correo, teléfono), dirección, cuotas, tarjeta (franquicia y últimos 4, si la pasarela los da), `chargeId`, `gatewayCheckedAt`, motivo de error, `version`, fechas. Mientras está `PENDING`: `GSI1PK = PENDING`, `GSI1SK = <createdAt>#<id>` |
| Entrega | `TRANSACTION#<id>` | `DELIVERY` | id, estado, dirección, ventana estimada |
| Referencia | `REFERENCE#<reference>` | `REFERENCE` | `transactionId` (unicidad y búsqueda por referencia) |
| Cobro | `CHARGE#<chargeId>` | `CHARGE` | `transactionId` (para avisos de la pasarela que no traigan la referencia) |
| Cliente | `CUSTOMER#<correo normalizado>` | `CUSTOMER` | `customerId` (`CUS-` y los 20 primeros caracteres de `sha256(correo normalizado)`: sale del correo, sin leer antes ni carrera entre dos primeras compras), nombre, teléfono, primera y última compra |
| Idempotencia | `IDEMPOTENCY#<clave>` | `IDEMPOTENCY` | `requestHash`, `transactionId`, `expiresAt` (24 h; el TTL de DynamoDB tarda en borrar, así que una clave vencida se trata como inexistente) |

Patrones de acceso (ninguno usa `Scan`; el rol de la función ni siquiera tiene ese permiso):

| Acceso | Operación | Consistencia |
|---|---|---|
| Listar el catálogo | `Query PK = PRODUCT` | eventual |
| Leer productos para cotizar | `BatchGetItem` de los ids del carrito | eventual (la condición de la escritura decide) |
| Pagar: apartar stock + transacción + referencia + cliente + idempotencia | un `TransactWriteItems` | — |
| Leer una transacción con su entrega | `Query PK = TRANSACTION#<id>` (trae los dos ítems) | fuerte |
| Buscar por referencia (consulta del pedido) | `GetItem REFERENCE#…` y luego la transacción | fuerte |
| Buscar la transacción de un aviso de la pasarela (webhook) | `GetItem CHARGE#<chargeId>` y luego la transacción | fuerte |
| Resolver un pago (aprobar, rechazar, anular) | un `TransactWriteItems` condicionado al estado | — |
| Transacciones pendientes para el barrido | `Query GSI1 PK = PENDING`, `SK < hace 2 minutos`, con límite y cursor (el barrido recorre páginas) | eventual |
| Repetición de una petición de pago | `GetItem IDEMPOTENCY#…` (antes de cotizar, y de nuevo si la escritura chocó con esa clave) | fuerte |

El ítem de cada producto vive en una sola partición (`PRODUCT`): son seis ítems y se listan con una lectura.
`stock` es lo disponible para vender: baja al apartar (transacción `PENDING`) y vuelve si el pago no se
aprueba. `tamaño del lote − stock` es lo vendido o apartado, que es lo que la barra del frontend muestra
como «vendidas».

La siembra (`catalog.seed.ts`) escribe cada producto con `attribute_not_exists(PK)`: volver a desplegar no
toca ni el stock ni los datos de un producto que ya existe. Reponer el stock es una operación manual
(ver «Operación: reiniciar la demo»).

Dinero: enteros en centavos y moneda `COP` (`Money`), nunca números con decimales. El API expone
`amountInCents`.

## API HTTP

Base: `/api/v1`. Llega por la misma CloudFront que sirve la SPA (mismo origen: sin CORS en producción).

| Método y ruta | Qué hace | Respuestas |
|---|---|---|
| `GET /health` | Vida del servicio | 200 |
| `GET /products` | Catálogo con stock | 200 |
| `GET /products/{productId}` | Un café | 200 · 404 `PRODUCT_NOT_FOUND` |
| `POST /checkout/quotes` | Cotiza un pedido: líneas, productos, tarifa base, envío, total | 200 · 400 · 404 `PRODUCT_NOT_FOUND` · 409 `OUT_OF_STOCK` |
| `GET /checkout/terms` | Los términos que se aceptan antes de pagar, con fichas nuevas de un solo uso | 200 · 503 `PAYMENT_GATEWAY_UNAVAILABLE` |
| `POST /transactions` | Crea la transacción `PENDING`, aparta el stock y cobra | 201 · 200 (repetición) · 400 · 404 · 409 `OUT_OF_STOCK` · 409 `AMOUNT_MISMATCH` · 422 `IDEMPOTENCY_KEY_REUSED` |
| `GET /transactions/{transactionId}` | Estado de una transacción (consulta la pasarela si sigue pendiente) | 200 · 404 `TRANSACTION_NOT_FOUND` |
| `POST /transactions/lookup` | «Mi pedido»: por referencia y correo | 200 · 404 `TRANSACTION_NOT_FOUND` (igual si el correo no coincide) |
| `POST /webhooks/payment-gateway` | Avisos de la pasarela | 200 · 401 firma inválida · 500 (para que reintente) |

Validaciones que piden las situaciones reales:

- **Pedido**: entre 1 y 6 líneas, sin cafés repetidos, de 1 a 5 bolsas por café (`MAX_BAGS_PER_COFFEE`),
  productos que existan.
- **Total esperado**: `POST /transactions` recibe `expectedTotalInCents`, el total del resumen que vio la
  persona. Si el total calculado ahora no coincide (cambió un precio), responde `409 AMOUNT_MISMATCH` con
  la cotización nueva y no cobra nada.
- **Idempotencia**: `POST /transactions` exige la cabecera `Idempotency-Key` (UUID). La misma clave con el
  mismo cuerpo devuelve la misma transacción (`200`, cabecera `Idempotent-Replayed: true`); con otro cuerpo,
  `422 IDEMPOTENCY_KEY_REUSED`. La clave se guarda en la misma escritura atómica y vence a las 24 h.
  La comparación del cuerpo deja fuera los tokens de un solo uso (`cardToken`, `acceptanceToken`,
  `personalAuthToken`): un reintento con la misma clave y tokens nuevos repite la transacción.
- **Cliente y entrega**: nombre de al menos dos palabras, correo válido (se normaliza a minúsculas),
  celular colombiano de 10 dígitos que empieza por 3, dirección obligatoria y detalle opcional, ciudad como
  texto libre (de 2 a 60 caracteres) y departamento que debe ser uno de los 32 de Colombia o Bogotá D. C.
- **Pago**: token de tarjeta, cuotas de 1 a 36 y los dos tokens de aceptación (reglamento y datos
  personales).
- **Tamaño**: cuerpos de hasta 16 KB; cadenas con longitud máxima en cada esquema.
- **Datos personales en respuestas**: `GET /transactions/{id}` devuelve el correo enmascarado
  (`a***@example.com`) y la ciudad de la entrega, no la dirección; quien tiene solo el enlace no ve los
  datos completos. `POST /transactions/lookup`, que prueba conocer el correo, devuelve todo.
- **Sin datos personales en la URL**: la consulta del pedido es `POST` con cuerpo, para que el correo no
  quede en registros de acceso.

Identificadores:

- `transactionId`: UUID v7 (va en la URL de la SPA; 74 bits aleatorios).
- `reference`: `LAD-` y diez caracteres en base 32 de Crockford (sin letras ambiguas), por ejemplo
  `LAD-7K2Q9DXM4P`. No es enumerable (a diferencia de un consecutivo) y la escritura garantiza que sea
  única. Es la referencia que recibe la pasarela, que también exige que sea única: así una repetición del
  cobro nunca crea un segundo cargo.

## El pago

### Estados de la transacción

```
            ┌── approved ──▶ APPROVED ── voided ──▶ VOIDED
            │
 PENDING ───┼── declined ──▶ DECLINED
            │
            ├── error ─────▶ ERROR
            │
            └── voided ────▶ VOIDED
```

| Paso | Efecto en la misma escritura |
|---|---|
| `PENDING → APPROVED` | Se crea la entrega (`PREPARING`, llega entre 2 y 4 días hábiles después). El stock ya estaba apartado: no cambia. |
| `PENDING → DECLINED / ERROR / VOIDED` | Se devuelve el stock apartado. |
| `APPROVED → VOIDED` (anulación posterior) | La entrega pasa a `CANCELLED` y se devuelve el stock. |

Cada paso está condicionado al estado y a la versión que se leyeron: un aviso repetido no cambia nada y
la operación responde con el estado actual. Las reglas de qué paso es válido viven en `Transaction`.

**Quién cerró la transacción.** Cada cierre guarda `closedBy`:

- `gateway`: el estado final lo informó la pasarela. Sus estados finales son definitivos y no se reabren.
  La transacción lleva además `stockReserved`: el stock solo se devuelve si está apartado (un pago tardío sin
  stock no devuelve bolsas que nunca se tomaron).
- `store`: el cierre lo decidió la tienda sin un estado final de la pasarela. Pasa cuando la pasarela
  rechazó la petición de cobro, o cuando confirmó que la referencia no existe (ver «Pendientes sin cobro
  registrado»).

Si después llega un `APPROVED` de la pasarela para una transacción cerrada por la tienda, el aviso
**gana**: la transacción pasa a `APPROVED` y se intenta volver a apartar el stock con la misma condición
de siempre.

Si lo que llega después es otro estado final de la pasarela (`DECLINED`, `VOIDED` o `ERROR`), el cierre de la
tienda se corrige sin efectos: la transacción pasa a ese estado con `closedBy: gateway` (el stock ya se había
devuelto) y desde ahí es definitiva.

- Si alcanza, la entrega nace en `PREPARING`.
- Si no alcanza, la entrega nace en `ON_HOLD` y se dispara una alarma (`PAID_WITHOUT_STOCK`). La SPA
  muestra el pago aprobado y explica que se confirma la disponibilidad. No se vende stock que no existe,
  y no se marca como fallido un pago cobrado. Los reembolsos quedan fuera de alcance: los resolvería una
  persona.

Estados de la entrega que produce el backend: `PREPARING`, `ON_HOLD` y `CANCELLED`. `SHIPPED` y
`DELIVERED` existen en el contrato para el seguimiento, pero nada los produce todavía.

### Pagar (`POST /transactions`)

1. Validar la petición en el borde (Zod) y armar la entrada del caso de uso. Si la clave de idempotencia ya
   existe, se responde antes de cotizar: la misma clave y el mismo cuerpo devuelven la transacción guardada
   (con su estado de ahora) y otro cuerpo da `422`.
2. Cotizar con los precios actuales (`ProductCatalog`) y comparar con `expectedTotalInCents`.
3. `Transaction.place(...)`: transacción `PENDING` con referencia nueva, líneas con precio congelado,
   montos, cliente y dirección.
4. En una unidad de trabajo, confirmada con un solo `TransactWriteItems`:
   - apartar el stock de cada café, con la condición `stock >= cantidad` (`StockReservations`, de
     `catalog`);
   - crear la transacción, su referencia y su clave de idempotencia, con la condición de que no existan;
   - crear o actualizar el cliente por su correo.
   Si una condición falla, la causa decide la respuesta: stock (`409 OUT_OF_STOCK`, con lo disponible que
   DynamoDB devuelve en la misma respuesta), idempotencia (repetición o `422`), o referencia repetida
   (otra referencia y un reintento).
5. Cobrar (`PaymentGateway` → `ChargeCard`): monto en centavos, `COP`, firma de integridad, correo,
   nombre y celular del cliente, token de tarjeta, cuotas y los dos tokens de aceptación.
   - La pasarela acepta: se guarda el `chargeId` (y su ítem `CHARGE#…`). Si ya trae un estado final, se
     resuelve en el acto.
   - La pasarela rechaza la petición (token vencido, datos inválidos): la transacción pasa a `ERROR` con un
     motivo fijo de la tienda y se devuelve el stock. El motivo de la pasarela solo va al log, sin datos
     personales. Si la tienda no puede leer el secreto de integridad, no envía nada y cierra igual.
   - No hay respuesta (tiempo límite, error 5xx): la transacción queda `PENDING` sin `chargeId`. No se
     marca como fallida, porque la pasarela pudo haber cobrado (ver «Pendientes sin cobro registrado»).
6. Responder `201` con la transacción.

El token de la tarjeta se usa una vez en el paso 5 y no se guarda.

### Resolver (`SettleTransaction`)

Lo llaman el webhook, la consulta al leer y el barrido, siempre con lo que dijo la pasarela (`reference` o
`chargeId`, y el estado ya traducido). Aplica el paso de la máquina de estados en una escritura atómica.
Es idempotente.

### Pendientes sin cobro registrado

Si el paso 5 no obtuvo respuesta, la transacción queda `PENDING` sin `chargeId`. El webhook solo la resuelve si
firma la referencia; si no, cuando el barrido la toma (pasados 2 minutos), le
pregunta a la pasarela por la referencia:

- **La encuentra**: adopta su `chargeId` y su estado.
- **La pasarela dice que no existe**: la transacción sigue `PENDING` hasta pasadas 24 horas, la ventana en
  que la pasarela reintenta sus avisos. Recién entonces pasa a `ERROR` (`closedBy: store`) y devuelve el
  stock. Si aun así llegara un `APPROVED`, se aplica la regla de «Quién cerró la transacción».
- **La pasarela no ofrece la consulta por referencia**: hay que comprobarlo en el sandbox, porque la
  documentación no la menciona. En ese caso la transacción se queda `PENDING`, se registra una alerta y la
  SPA la sigue mostrando como «en proceso».

Un cierre decidido por la tienda siempre deja abierta la vía para corregirse si la pasarela informa otra
cosa.

### El barrido

Recorre las pendientes de la más vieja a la más nueva, por páginas, y revisa hasta `limit`. Antes de consultar
a la pasarela toma con `claimGatewayCheck` una reserva de 4 minutos por transacción, menos que el intervalo
del barrido: la que ya se revisó (por el barrido o al leerla) se salta y se pasa a la siguiente. Así las que
nunca se cierran (la pasarela no responde o no sabe buscar por referencia) no llenan el lote ni dejan sin
revisar a las más nuevas. Una que falla se registra y las demás siguen.

## La pasarela (módulo `payments`)

- **Llaves**: la privada (crear y consultar transacciones), el secreto de integridad (firmar cada cobro) y
  el secreto de eventos (verificar avisos) viven en SSM Parameter Store como `SecureString`, creados a mano
  una vez por etapa (CloudFormation no crea `SecureString`). La función los lee al arrancar en frío y los
  guarda en memoria. En local salen de `.env` (ignorado por git). La URL base de la API de la pasarela
  también es configuración, nunca una constante.
- **Firma de integridad**: SHA-256 de `referencia + montoEnCentavos + moneda + secretoDeIntegridad`.
- **Tiempo límite** en cada llamada (`AbortSignal.timeout`, 15 s: en el sandbox el cobro tardó hasta 5 s), por
  debajo del de la función.
- **Respuestas validadas** con Zod: una respuesta que no se puede leer cuenta como `unknown` (sin respuesta) y
  se registra sin su cuerpo. El cliente de la pasarela no lanza por problemas de la pasarela: devuelve
  `rejected` (4xx), `unknown` o `unsupported`.
- **Traducción**: los estados de la pasarela (`PENDING`, `APPROVED`, `DECLINED`, `VOIDED`, `ERROR`) se
  traducen a los de la transacción en `charge-status.mapping.ts`. Ningún nombre de campo, estado o código
  de la pasarela sale de este módulo.
- **Doble para desarrollo y pruebas**: `fake-gateway.api.ts` responde como el sandbox según la tarjeta
  (token terminado en `4242` aprueba, `1111` rechaza, `0002` queda `PENDING` 45 s y luego aprueba, cualquier
  otro termina en `ERROR`). La configuración elige entre el doble y la pasarela real.

### Los términos de aceptación (`GET /checkout/terms`)

La ruta oficial de la pasarela para las fichas de aceptación es `GET /merchants/info` con la cabecera
`x-merchant-public-key`. Un navegador no puede llamarla: esa cabecera propia obliga a una consulta previa
CORS que la pasarela no responde con cabeceras CORS. Por eso la llama el backend, desde el servidor, y la
SPA lee `GET /checkout/terms` en su mismo origen.

1. `GetAcceptanceTerms` pide los términos a la pasarela con la llave pública (`PAYMENT_GATEWAY_PUBLIC_KEY`: no
   es un secreto, es obligatoria con `PAYMENT_GATEWAY_MODE=live` y nunca va a los logs). La consulta no lleva
   `Authorization`.
2. El adaptador valida el cuerpo con Zod: la ficha y el enlace de `presigned_acceptance` (reglamento) y de
   `presigned_personal_data_auth` (datos personales); los enlaces deben ser `https://`.
3. Responde `{ endUserPolicy: { token, permalink }, personalDataAuth: { token, permalink } }`.
4. Las fichas son de un solo uso y un `422` también las consume: cada llamada pide unas nuevas y el API nunca
   las guarda en caché (`Cache-Control: no-store`).
5. Pasarela caída, tiempo límite, 4xx o 5xx, o un cuerpo que no se puede leer: `503 PAYMENT_GATEWAY_UNAVAILABLE`
   con un mensaje fijo, sin texto de la pasarela.

El doble (`fake-gateway.api.ts`) entrega fichas falsas nuevas en cada llamada (`fake-end-user-policy-<n>`,
`fake-personal-data-auth-<n>`) y enlaces `https://` de ejemplo.

### El webhook

1. Validar la forma del aviso (Zod).
2. Verificar la firma: concatenar los valores de `data` en las rutas que lista `signature.properties` (en
   ese orden), el `timestamp` y el secreto de eventos; SHA-256; comparar en tiempo constante con
   `signature.checksum` (o la cabecera `X-Event-Checksum`). La lista de propiedades se lee del aviso, nunca
   se fija en el código. Firma inválida: `401` y un registro de advertencia sin el cuerpo.
3. Comprobar que `environment` corresponde al configurado (en `dev`, solo `test`).
4. Un tipo de evento que no interesa (todo lo que no sea `transaction.updated`): `200` y nada más.
5. Traducir y pasar a `checkout` (`PaymentResults.settle`), buscando la transacción por el `chargeId` firmado; la
   referencia se usa solo si `transaction.reference` está entre las propiedades firmadas.
6. `200`. Si algo de infraestructura falla, `500`: la pasarela reintenta y el barrido también lo cubre.

No se rechazan avisos por antigüedad del `timestamp`: los reintentos legítimos llegan horas después. La
protección contra repeticiones es que resolver sea idempotente.

## Seguridad

- **Tarjeta**: el backend solo ve el token. Ni el número ni el CVC llegan aquí.
- **Llaves**: en SSM (`SecureString`), con permiso solo sobre esos parámetros; nunca en el repo, en
  variables de entorno visibles ni en el frontend.
- **Validación** de todo lo que entra, con tamaños máximos; errores sin trazas internas.
- **Logs** sin datos personales: mensaje fijo y contexto con ids, códigos y duraciones; nunca cuerpos,
  cabeceras, tokens, nombres, correos ni direcciones.
- **Consulta del pedido** sin enumeración: referencias aleatorias y la misma respuesta si la referencia no
  existe o el correo no coincide.
- **Mismo origen**: SPA y API bajo la misma CloudFront, con su política de cabeceras de seguridad (HSTS,
  CSP, `X-Content-Type-Options`, `frame-ancestors 'none'`, `Referrer-Policy`). Las respuestas del API
  llevan `Cache-Control: no-store`.
- **El API solo por CloudFront**: CloudFront agrega una cabecera secreta al origen y el API rechaza lo que
  llegue sin ella, así las cabeceras y los límites aplican siempre.
- **Límites de tasa** en la etapa de API Gateway. Un WAF con límite por IP queda fuera por costo.
- **Permisos mínimos**: la función del API puede leer y escribir solo su tabla (sin `Scan`) y leer solo sus
  parámetros.

## Notificaciones

Nadie envía correos: SES empieza en modo sandbox (solo envía a direcciones verificadas), así que los
evaluadores no los recibirían. La SPA no promete correos. `SettleTransaction` sí deja un punto de
extensión (un puerto `Notifier` con un adaptador que solo registra el hecho); conectar SES después no toca
el negocio.

## Ejecución en AWS

- **Función `api`**: Nest sobre Fastify con `@fastify/aws-lambda`, empaquetada con esbuild en un solo
  archivo; Node 24, arm64, 512 MB; detrás de un API HTTP de API Gateway (v2). Meta de arranque en frío:
  menos de 1,5 s.
- **Función `reconcile`**: el mismo código, con un _application context_ de Nest (sin servidor HTTP); la
  invoca EventBridge Scheduler cada 5 minutos y ejecuta `ReconcilePendingTransactions` con un límite de 10
  por ronda: las consultas van una tras otra, de hasta 15 s cada una (150 s, bajo su tiempo límite de 4 min).
- **Función `seed`**: recurso personalizado de CloudFormation que siembra el catálogo al crear la pila. En
  `Update` y `Delete` responde el `PhysicalResourceId` que manda la pila, para que no se tome como reemplazo.
- **CloudFront**: `/*` a S3 (la SPA) y `/api/*` al API HTTP.
- **Configuración**: variables de entorno solo para lo no secreto (etapa, nombre de la tabla, nombres de
  los parámetros, URL base de la pasarela); los secretos en SSM.

El detalle de la infraestructura (pilas, permisos, despliegue con OIDC) va en su propio diseño.

## Desarrollo local

- `npm run dev -w apps/api`: servidor local con adaptadores en memoria y el doble de la pasarela. No
  necesita AWS ni llaves.
- Modo opcional contra DynamoDB Local (contenedor) y el sandbox real, con un `.env` local.
- Swagger UI en `/api/docs` en local; en AWS, en `/docs/index.html`, y el documento OpenAPI en
  `/openapi.json`, como archivos estáticos junto a la SPA.

## Operación: reiniciar la demo

El stock de la demo es bajo a propósito (para mostrar «Últimas 3» y «Agotado»), y cada compra aprobada en el
sandbox lo baja. No hay reposición automática: antes de enviar el enlace a los evaluadores, Carlos corre un
comando que deja la tienda como recién desplegada.

```
npm run ops:reset-demo -w apps/api -- --stage <etapa> [--purge]
```

- **Por defecto**: devuelve cada producto a los datos y el stock de `catalog.seed.ts` (caso de uso
  `RestockCatalog`).
- **`--purge`**: además borra todo lo que no es catálogo (transacciones, entregas, referencias, cobros,
  clientes y claves de idempotencia), para que «Mi pedido» quede vacío.
- **Se niega a correr** si hay transacciones `PENDING`, porque reponer encima de stock apartado permitiría
  vender de más. `--force` lo salta, a conciencia.
- Pide confirmación escribiendo el nombre de la etapa, e imprime qué cambió.
- Corre en la máquina de quien opera, con sus credenciales de AWS (perfil de SSO), no con el rol de la
  función. Por eso puede recorrer la tabla para el `--purge`, mientras la función del API sigue sin permiso
  de `Scan`.

El comando vive en `src/entrypoints/cli/` y arma los mismos adaptadores de DynamoDB que usa la
función: el stock se repone por el repositorio, con sus pruebas, no con un script aparte.

## Pruebas

| Nivel | Qué prueba | Cómo |
|---|---|---|
| Dominio | Entidades, objetos de valor, `Money`, `Result`, máquina de estados | Unitarias puras |
| Casos de uso | Cada caso con sus caminos de éxito y de error | Con adaptadores en memoria, el doble de la pasarela y un reloj fijo; sin mocks de módulos |
| Contratos de puertos | Cada repositorio y la unidad de trabajo se comportan igual en memoria y en DynamoDB | La misma batería contra los dos; DynamoDB Local en el CI |
| Pasarela | El adaptador HTTP arma bien las peticiones, valida respuestas, respeta tiempos límite; firmas con vectores conocidos | Servidor HTTP local que imita la pasarela; una batería opcional contra el sandbox real, solo si hay llaves |
| HTTP | Rutas, validaciones, traducción de errores, idempotencia, webhook | La aplicación de Nest completa en memoria, entrando por los controladores |
| Lambda | Los handlers con eventos reales de API Gateway y del programador | Eventos de ejemplo |
| Arquitectura | Las reglas de capas y módulos | `dependency-cruiser` en el CI |

Jest con `@swc/jest`. Umbral de cobertura en la configuración: 80 % global (líneas, ramas, funciones y
sentencias); el CI falla por debajo. Meta: 90 %.

## Observabilidad

Logs JSON por el puerto `Logger` (una línea por petición, con id de correlación, ruta, estado y duración),
métricas en el formato de CloudWatch (EMF) dentro de esas líneas, y una alarma si quedan transacciones
`PENDING` de más de 30 minutos.

## Lo que esto le pide al frontend

El diseño del frontend se actualiza con estos cambios respecto al mockup:

- Montos en centavos (`amountInCents`); la SPA formatea.
- El resumen usa `POST /checkout/quotes` y envía su total como `expectedTotalInCents`; ante
  `AMOUNT_MISMATCH` muestra la cotización nueva.
- `POST /transactions` con la cabecera `Idempotency-Key`, estable mientras dure el intento.
- La referencia cambia de formato (`LAD-7K2Q9DXM4P`): la validación de «Mi pedido» también.
- «Mi pedido» usa `POST /transactions/lookup`.
- `GET /transactions/{id}` trae el correo enmascarado y la ciudad, no la dirección completa.
- Con la pasarela real, solo la tarjeta `4242…` aprueba; la tarjeta lenta solo existe con el doble.

## Decisiones de diseño (para revisar)

- Tres módulos (`catalog`, `checkout`, `payments`) con una unidad de trabajo compartida.
- Nest solo en el borde; núcleo cableado a mano en `composition/`.
- `Result` propio; errores esperados como valores, fallas de infraestructura como excepciones.
- Zod en todos los bordes con un pipe propio explícito (`nestjs-zod` no soporta Nest 12); el `Hasher`
  vive en `shared` porque lo usan `checkout` (idempotencia) y `payments` (firmas).
- Cotización en el backend y `expectedTotalInCents` para no cobrar un total distinto al visto.
- Referencias aleatorias en vez de consecutivas; consulta del pedido por `POST`.
- Correo enmascarado en `GET /transactions/{id}`.
- Webhook + consulta al leer + barrido; nunca liberar stock de un pago sin confirmar.
- Anulación (`VOIDED`) contemplada en la máquina de estados aunque la tienda no la inicie.
- `closedBy` en cada cierre: un `APPROVED` tardío reabre un cierre decidido por la tienda, vuelve a apartar
  stock y, si no alcanza, deja la entrega en `ON_HOLD` con una alarma.
- Una transacción sin cobro registrado solo se cierra como `ERROR` después de 24 horas.
- El comando de reinicio se niega a correr con pagos pendientes; `--purge` es opcional.

Decidido por Carlos: DynamoDB con Lambda; un solo repositorio con ramas `chore/setup`, `feat/api`,
`feat/infra`, `feat/web` y `docs/readme`; reposición del stock solo manual, con un comando, antes de
enviar el enlace.
- Secretos en SSM Parameter Store, no en Secrets Manager (gratis a esta escala) ni en variables de entorno.
- API y SPA bajo la misma CloudFront, con cabecera secreta hacia el API.
- Fastify en vez de Express dentro de Nest, por el arranque en frío.

## Lo que queda a criterio del constructor

- Versiones exactas de dependencias y la configuración fina de Jest, ESLint y esbuild.
- El logger concreto detrás del puerto `Logger`.
- La forma exacta de las vistas y los DTOs, siempre que respeten este documento y el OpenAPI generado.
- Los datos de cada café del catálogo semilla (los del mockup).
- Los textos de los mensajes de error del API.
