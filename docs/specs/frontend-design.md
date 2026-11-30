# Frontend de Ladera Store: diseño

Estado: borrador para revisión · 29 de noviembre de 2026

## Intención

Ladera Store vende seis cafés de un solo lote de Medellín. Este documento describe su SPA (`apps/web`):
catálogo con stock, carrito o compra directa, pago con tarjeta a través del sandbox de la pasarela de pagos,
estado del pago y consulta del pedido sin cuenta. Habla con el API de `docs/specs/backend-design.md`.

El mockup aprobado manda en la experiencia: pantallas, textos, componentes y CSS Modules se reutilizan. Este
diseño decide lo que el mockup simulaba: el estado en Redux, las rutas reales, los adaptadores HTTP, la
tokenización con la pasarela, la persistencia y las pruebas.

La SPA tiene que hacer bien cuatro cosas que se van a mirar de cerca:

1. **No cobrar dos veces ni un total distinto al que se vio.** Un doble clic, una red que se cae justo
   después de que el backend creó la transacción o una recarga a mitad del pago terminan en una sola
   transacción, y se paga el total que mostró el resumen.
2. **No perder el progreso.** Recargar en cualquier paso deja a la persona donde iba. Si sale con un pago
   en curso, el pago no se pierde y no se puede pagar otra vez hasta que se resuelva.
3. **No dejar escapar la tarjeta.** El número y el CVC solo existen en el formulario y en la petición de
   tokenización.
4. **Verse y funcionar bien en un iPhone SE** y en los navegadores actuales.

## Metas

- El flujo del enunciado en cinco pasos: producto → tarjeta y entrega (modal de dos pasos) → resumen →
  estado final → producto con el stock actualizado. A eso se suman el carrito, la compra directa, los
  filtros y el orden del catálogo, «Mi pedido» y el pago lento, todo como en el mockup.
- Redux Toolkit (Flux) con RTK Query, slices y listener middleware. React Router con URLs reales. Puertos
  y adaptadores.
- Jest y React Testing Library con más de 80 % en sentencias, ramas, funciones y líneas, exigido por
  `coverageThreshold` (meta: 90 %).
- Despliegue estático en S3, detrás de la misma CloudFront que sirve `/api/*`.

## No metas

- Cuentas, cupones, búsqueda de texto u otros idiomas.
- SSR, PWA o modo sin conexión.
- Correos o notificaciones: nadie los envía, así que ningún texto los promete.
- La galería de pantallas del mockup (`?demo=`) y su simulación de caída (`?simular=`). En la app real esos
  estados se prueban con los adaptadores falsos.

## Anti-metas

- Que el número de tarjeta o el CVC entren a Redux (estado, acciones, `meta.arg` de un thunk,
  `originalArgs` de RTK Query), a localStorage, a la URL, a un log o a un mensaje de error.
- Que la SPA decida el monto. El total que se muestra antes de pagar es la cotización del backend.
- Que una falla del API o de la pasarela deje la pantalla en blanco o sin salida.
- Que el nombre de la empresa de la prueba, una ruta local o un valor con forma de llave aparezca en el
  repositorio.

## Restricciones

Del enunciado:

- SPA en React. Redux es obligatorio y sigue Flux. No se permiten otros frameworks.
- Mobile first, con el iPhone SE (375 × 667) como referencia mínima. Layout con flexbox o grid. Tiene que
  funcionar en los navegadores actuales.
- Jest, con más de 80 % de cobertura.
- Los datos de la transacción se guardan de forma segura en el estado o en localStorage. De la tarjeta
  solo se guardan el token, la franquicia y los últimos 4 dígitos.
- El progreso se recupera al recargar.
- Se detectan Visa y Mastercard. Los datos de prueba son falsos pero tienen estructura válida.
- Se despliega en AWS.

Del proyecto:

- Workspace `apps/web` del monorepo: npm workspaces, `tsconfig.base.json`, un solo `eslint.config.js` en
  la raíz, Prettier, CI, `scripts/run-in-workspaces.mjs` y la guardia de nombres.
- Node 24 y TypeScript 6.0.3.
- Mismo origen que el API: la SPA llama a rutas relativas `/api/v1/...`, así que no hay CORS.
- La pasarela se llama «la pasarela de pagos» en todo el repositorio. Su URL base (que contiene el nombre
  prohibido) y su llave pública llegan por variables de entorno de compilación, desde los secretos del CI.
  Nunca están en el repositorio.

Contratos con la infraestructura:

- **CSP estricta, sin `'unsafe-inline'`.** Ni `index.html` ni el build tienen `<script>` o `<style>` en
  línea. Las fuentes se sirven desde el propio sitio (`@fontsource`, como en el mockup), sin CDN ni
  terceros. El favicon es un archivo, no un `data:`. Vite no convierte recursos en `data:`
  (`assetsInlineLimit: 0`). Las props `style` de React se aplican por CSSOM, que la CSP permite.
- **Ninguna ruta de la SPA termina en un segmento con punto.** La función de CloudFront que sirve los
  enlaces profundos trata esas rutas como archivos. Por eso los ids de café y de transacción nunca llevan
  punto.
- **`VITE_PAYMENT_GATEWAY_BASE_URL` incluye `/v1`**: es la base del API de la pasarela, el mismo valor que
  usa el backend. Los adaptadores le agregan `/merchants/{llave}` y `/tokens/cards`.

## Enfoques considerados

| Decisión | Opciones | Elegida | Por qué |
|---|---|---|---|
| Base | Astro (como el mockup), Vite + React | **Vite 8 + React 19** | El enunciado prohíbe otros frameworks; Vite genera la SPA estática que va a S3 |
| Navegación | Estado en Redux y hash (mockup), React Router con datos | **React Router 8, `createBrowserRouter`** | URLs reales, atrás y adelante sin código propio, `useBlocker`, y la misma definición con `createMemoryRouter` en las pruebas |
| Estado | `useReducer` (mockup), Redux Toolkit | **RTK 2 + RTK Query + listener middleware** | Redux es obligatorio; caché, sondeo e invalidación sin código artesanal |
| Acceso a datos | `fetch` en los componentes, puertos y adaptadores | **Puertos `StoreApi` y `PaymentGateway`** | Adaptadores HTTP y falsos intercambiables; pruebas sin red ni mocks de módulos |
| Validación en el borde | Confiar en los tipos, guardas escritas a mano, Zod | **Zod 4 (la versión del API)** | Respuestas del API y de la pasarela, variables de entorno y lo leído de localStorage se validan igual que en el backend |
| Tipos del API | A mano, generados del OpenAPI | **Esquemas Zod a mano ahora, tipos generados al final** | `apps/api/openapi.json` llega con la tarea 11 del backend; el frontend no espera y una tarea final concilia |
| Modo de Jest | ESM (como el API), CommonJS | **CommonJS** | Ver «Pruebas» |
| Pruebas en navegador real | Ninguna, Playwright | **Playwright, opcional** | Comprueba 375 × 667 en Chromium, Firefox y WebKit; no cuenta para la cobertura |

## Arquitectura

### Árbol de `apps/web`

```
apps/web/
  index.html · vite.config.ts · jest.config.js · tsconfig.json · .env.example
  public/             favicon.svg (archivo: la CSP no admite data:)
  scripts/            check-dist.mjs (el build no tiene nada en línea)
  src/
    main.tsx          raíz de composición: lee import.meta.env, arma puertos, store y router
    config/           web-config.ts (variables de entorno validadas con Zod)
    domain/           tipos y reglas puras: catálogo, carrito, tarjeta, validación, dinero, fechas,
                      referencia, lugares, transacción, checkout, ids
    ports/            store-api.port.ts · payment-gateway.port.ts · key-value-storage.port.ts
                      port.errors.ts · ports.ts
    adapters/
      http/           http-store-api.adapter.ts · fetch-json.ts · api.schemas.ts · api.mappers.ts
                      generated/ (tipos del OpenAPI, tarea final)
      gateway/        http-payment-gateway.adapter.ts · gateway.schemas.ts
      fake/           fake-store-api.adapter.ts · fake-catalog.seed.ts · fake-payment-gateway.adapter.ts
      storage/        browser.storage.ts · memory.storage.ts
    store/            api.ts · app.actions.ts · cart.slice.ts · checkout.slice.ts · payment.slice.ts
                      order.slice.ts · selectors.ts · pay-order.thunk.ts · persistence.ts
                      listeners/ · make-store.ts · hooks.ts
    app/              routes.tsx · AppShell.tsx · guards.tsx · navigation.ts · ports-context.tsx
                      build-ports.ts · create-app.tsx · use-tokenize-card.ts · use-slow-payment.ts
                      screens/
    ui/               kit/ · catalog/ · checkout/ · payment/ · order/ (componentes y CSS Modules)
    styles/           tokens.css · global.css
  test/               espejo de src/, más support/ (render-app, stub-ports, money-text)
  e2e/                Playwright (opcional)
```

### Capas

| Capa | Qué es | Puede importar |
|---|---|---|
| `domain/` | Tipos, constantes y funciones puras del negocio | Nada de fuera de `domain` |
| `ports/` | Interfaces de lo que el estado necesita del exterior, y sus errores | `domain` |
| `adapters/` | Implementaciones de los puertos | `ports`, `domain`, `zod` |
| `store/` | Redux: slices, RTK Query, thunks, listeners, persistencia | `ports` (tipos y errores), `domain`, RTK, `zod` |
| `ui/` | Componentes presentacionales: datos por props, eventos por callbacks | `domain` (tipos y formatos), `ui` |
| `app/` | Rutas, guardas, pantallas contenedoras y hooks que unen store, puertos y UI | Todo lo anterior salvo `adapters` (excepto `build-ports.ts`) |
| `config/` | Lectura y validación de las variables de entorno | `zod` |
| `main.tsx` | Composición | Todo |

Reglas, vigiladas por `no-restricted-imports` en ESLint, con un bloque por carpeta:

1. `domain` no importa React, Redux, Zod ni nada de fuera de `domain`.
2. `store` no importa adaptadores: recibe los puertos por el `extraArgument` del middleware de thunks.
3. `ui` no importa `store`, `ports`, `adapters` ni `app`.
4. Solo `app/build-ports.ts` y `main.tsx` importan adaptadores. Solo `main.tsx` lee `import.meta.env`.
5. Los componentes van en PascalCase (`CatalogPage.tsx`), igual que en el mockup. El resto va en
   kebab-case con sufijo de papel (`cart.slice.ts`, `store-api.port.ts`). No hay carpetas `utils`,
   `helpers` ni `common`. Ningún archivo pasa de 300 líneas (la regla del repo): `CheckoutModal` (686 en
   el mockup) se parte en el diálogo, el paso de tarjeta, el paso de entrega y los consentimientos.

### Puertos

```ts
interface StoreApi {
  listProducts(): Promise<Product[]>;
  quoteOrder(items: readonly CartLine[]): Promise<Quote>;
  placeOrder(request: PlaceOrderRequest, idempotencyKey: string): Promise<PlacedOrder>;
  getTransaction(transactionId: string): Promise<Transaction>;          // correo enmascarado
  lookUpTransaction(query: OrderQuery): Promise<Transaction>;           // vista completa
}
interface PlacedOrder { transaction: Transaction; replayed: boolean }

interface PaymentGateway {
  getLegalTerms(): Promise<LegalTerms>;          // los dos contratos: token y PDF de cada uno
  tokenizeCard(card: CardForm): Promise<CardSummary>;
}

interface KeyValueStorage { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }
interface Ports { storeApi: StoreApi; paymentGateway: PaymentGateway }
```

Errores que lanzan los adaptadores (`port.errors.ts`):

- `StoreApiError` con `code`, `status`, `details` (`shortages`, `quote` o `field`, ya traducidos al
  dominio) y `requestId`.
- `ConnectionError` con `reason`: `network`, `timeout` o `invalid-response`.
- `GatewayError` con `reason`: `rejected`, `network`, `timeout` o `invalid-response`.

Ningún mensaje de error lleva el cuerpo de la petición.

### Configuración y adaptadores

`parseWebConfig(env, mode)` valida las variables con Zod. Solo `main.tsx` le pasa `import.meta.env`, y
`vite.config.ts` la llama al compilar.

| Variable | Valores | Por defecto |
|---|---|---|
| `VITE_STORE_API` | `http`, `fake` | `fake` fuera del modo `production`; en `production` solo se acepta `http` |
| `VITE_API_BASE_URL` | Ruta o URL | `/api/v1` |
| `VITE_PAYMENT_GATEWAY` | `http`, `fake` | Igual que `VITE_STORE_API` |
| `VITE_PAYMENT_GATEWAY_BASE_URL` | URL `https://` del API del sandbox, terminada en `/v1` | Vacía en `.env.example` |
| `VITE_PAYMENT_GATEWAY_PUBLIC_KEY` | Llave pública de sandbox | Vacía en `.env.example` |

- `npm run build` (modo `production`) falla en cualquiera de estos casos, y el error nombra la variable,
  nunca su valor:
  - Falta una variable.
  - La URL no es `https` o no termina en `/v1` (la barra final se quita).
  - La llave no tiene el prefijo de llave pública de sandbox de la pasarela. Así una llave privada puesta
    por error nunca llega a un navegador.
  - Algún adaptador es `fake`.

  El pipeline de despliegue toma las dos variables de la pasarela de los secretos del CI. El CI de los PR
  compila en modo `ci`, con dobles, así que no las necesita.
- Las combinaciones que se usan:
  - Solo frontend: `fake` + `fake`.
  - API local en memoria con su doble de la pasarela: `http` + `fake`. Los tokens del doble del navegador
    (`tok_fake_<8>_<últimos 4>`) son los que entiende el doble del backend.
  - Despliegue: `http` + `http`.
- En desarrollo, Vite reenvía `/api` a `http://localhost:3000`, donde corre el `npm run dev` del API.

## Contrato con el API

Se usa como lo describe el diseño del backend («API HTTP», «El pago» y «Lo que esto le pide al
frontend»):

| Puerto | Petición | Notas |
|---|---|---|
| `listProducts` | `GET /products` | Seis cafés con `price.amountInCents` |
| `quoteOrder` | `POST /checkout/quotes` con `{ items }` | Alimenta el resumen; su total viaja como `expectedTotalInCents` |
| `placeOrder` | `POST /transactions` con la cabecera `Idempotency-Key` | `201` crea, `200` con `Idempotent-Replayed: true` repite |
| `getTransaction` | `GET /transactions/{id}` | Correo enmascarado y entrega solo con ciudad, estado y ventana |
| `lookUpTransaction` | `POST /transactions/lookup` con `{ reference, email }` | «Mi pedido»; el correo nunca va en la URL |

- Todo monto viaja y vive en centavos enteros (`…InCents`). La SPA solo formatea:
  `formatCOP(13_600_000)` da `$ 136.000`.
- Cada petición lleva `Accept: application/json`, `cache: 'no-store'` y `credentials: 'same-origin'`, y
  tiene tiempo límite con `AbortController`: 10 s, o 20 s para pagar (el backend espera hasta 8 s a la
  pasarela y puede arrancar en frío).
- Una respuesta que no es JSON, o que no tiene la forma esperada, es `ConnectionError('invalid-response')`,
  nunca un dato.
- La referencia es `LAD-` y diez caracteres de Crockford base 32. «Mi pedido» la normaliza antes de validar:
  quita espacios, pasa a mayúsculas y cambia `O` por `0` e `I` o `L` por `1`.

**Formas supuestas hasta que exista el OpenAPI.** Están en `api.schemas.ts` y salen de las vistas del plan
del backend (`ProductView`, `QuoteView`, `OwnerTransactionView` y `PublicTransactionView`): la respuesta es la
vista, sin envoltorio, y los montos son `{ amountInCents, currency: 'COP' }`. La tarea final genera los tipos
de `apps/api/openapi.json`, comprueba en compilación que los esquemas los cumplen y corrige solo
`api.schemas.ts` y `api.mappers.ts`. Lo que la SPA realmente lee:

- **Producto**: todo (id, nombre, región, origen, proceso, altitud, notas, presentación, lote, tamaño del
  lote, stock, precio, foto, lote nuevo y descripción).
- **Cotización**: líneas (café, nombre, cantidad, precio unitario y total de línea), bolsas, productos,
  tarifa base, envío y total.
- **Transacción**: id, referencia, estado, fecha, líneas, total, cuotas, tarjeta (si viene), correo y
  nombre, y la entrega (estado, ciudad y ventana; la dirección solo en la consulta del pedido). Las bolsas
  se calculan de las líneas.

**Errores.** Todos llegan como `{ error: { code, message, details, requestId } }`. La SPA nunca muestra
`message`: muestra su propio texto según el código.

| Código o falla | Dónde | Qué hace la SPA |
|---|---|---|
| `OUT_OF_STOCK` (`details.shortages`) | Cotizar o pagar | Ajusta el carrito (o la compra directa) a lo disponible, recarga el catálogo y explica con `describeAdjustments`. Si no queda nada, cierra el checkout |
| `AMOUNT_MISMATCH` (`details.quote`) | Pagar | Muestra la cotización nueva y pide pagar otra vez. No se cobró nada |
| `PRODUCT_NOT_FOUND` | Cotizar o pagar | Recarga el catálogo, quita lo que ya no existe y lo explica |
| `INVALID_ORDER`, `VALIDATION_FAILED` (`details.field`) | Pagar | «Revisa tus datos de entrega e inténtalo de nuevo.», con el botón para editarlos |
| `IDEMPOTENCY_KEY_REUSED` | Pagar | Descarta la clave y pide intentarlo de nuevo (con la regla de abajo, no debería pasar) |
| `TRANSACTION_NOT_FOUND` | Estado, «Mi pedido», vigilante | «No encontramos ese pago.» o el texto de «Mi pedido»; el vigilante suelta ese pago |
| 5xx, red, tiempo límite, respuesta inválida | Todo | Los textos de conexión del mockup. Al pagar, la clave del intento se conserva |
| Código desconocido | Todo | Igual que una falla de conexión, con el `requestId` en el estado para depurar |

## La pasarela desde el navegador

- **Base.** `{base}` es `VITE_PAYMENT_GATEWAY_BASE_URL`, que ya incluye `/v1`.
- **Contratos.** `GET {base}/merchants/{llave pública}`, sin cabeceras propias. Es una petición simple: no
  necesita preflight y el sandbox contesta con `access-control-allow-origin: *`. La ruta nueva,
  `GET {base}/merchants/info` con la cabecera `x-merchant-public-key`, obliga al navegador a un preflight
  `OPTIONS` que el sandbox contesta sin cabeceras CORS, así que ningún navegador puede llamarla. Si algún día se
  apaga la ruta con la llave en la URL, la alternativa duradera es un proxy en el backend. De `presigned_acceptance` y
  `presigned_personal_data_auth` se toma el token y el `permalink` de cada contrato. Un permalink que no sea
  `https:` se rechaza, porque se dibuja como enlace. Se piden al abrir el modal de datos y se cachean 30
  minutos. Hay una casilla por contrato, como pide la pasarela.
- **Tokenización.** `POST {base}/tokens/cards` con `Authorization: Bearer <llave pública>` y el cuerpo
  `{ number, cvc, exp_month, exp_year, card_holder }` (mes y año de dos dígitos). De la respuesta se toman
  `data.id`, `data.brand`, `data.last_four` y `data.expires_at` si viene.
- **Tiempo límite** de 10 s en cada llamada, con `AbortController` y `setTimeout` (no
  `AbortSignal.timeout`, que Safari 15 no tiene).
- **Tarjetas del sandbox:** `4242 4242 4242 4242` aprueba, `4111 1111 1111 1111` rechaza,
  `2303 7799 5100 0297` (Mastercard) aprueba y `2303 7799 5100 0354` (Mastercard) termina en error. El
  sandbox rechaza en la tokenización los números que parecen reales, como `5555 5555 5555 4444`. La tarjeta
  lenta (`4000 0000 0000 0002`) existe solo con los dobles.
- **El camino del número.** El formulario vive en el estado local de `CheckoutModal`. Al continuar, la UI
  llama a `onTokenize`, que la pantalla toma de `useTokenizeCard()` (lee la pasarela del contexto de
  puertos). En cuanto hay token, el formulario se vacía y Redux recibe solo el `CardSummary`
  (`token`, `brand`, `last4`, `holder`, `installments`, `expiresAt`). Ni thunks ni mutaciones reciben la
  tarjeta, porque RTK guarda sus argumentos.
- **El token vence.** `expiresAt` es lo que llegue primero: `expires_at` menos un minuto, o 30 minutos
  después de tokenizar. Con el token vencido, la tarjeta y los tokens de aceptación se descartan, y la
  persona vuelve a escribir la tarjeta.

## Estado (Redux Toolkit)

### Slices

| Slice | Estado | Lo cambian |
|---|---|---|
| `cart` | `lines: CartLine[]`, `notice: string \| null` | Agregar, cambiar cantidad, quitar; se ajusta al stock cuando llega el catálogo; al aprobarse un pago hecho desde el carrito, se le resta lo comprado (lo agregado después se queda) |
| `checkout` | `source` (carrito o compra directa), `delivery`, `rememberDelivery`, `card`, `acceptance`, `attempt: { key, fingerprint, request, inFlight } \| null`, `restored` | Empezar el checkout, enviar los datos, olvidar la entrega, descartar la tarjeta vencida, empezar un intento de pago; al resolverse el pago se limpian tarjeta, aceptación e intento |
| `payment` | `paying`, `current` (el pago en curso: id, referencia, correo, `startedAt` local, origen, ítems y tarjeta enmascarada), `lastSettled`, `lastPurchase` | El thunk de pago, el vigilante, cerrar avisos |
| `order` | `query: OrderQuery \| null` | «Mi pedido» |
| `api` | Caché de RTK Query | Ver abajo |

Las acciones se llaman `dominio/evento` (`cart/itemAdded`, `payment/settled`), como en el mockup. Las
pantallas pasan el stock en el payload de las acciones del carrito, para que el reducer aplique el tope de
5 por café sin leer otra slice.

Selectores memorizados: catálogo, producto por id, líneas, bolsas, carrito con precios, líneas del checkout
(carrito o compra directa), «¿hay un pago en curso?», «¿está listo el resumen?» (entrega, tarjeta vigente y
aceptación) y unidades de un café en el carrito.

### RTK Query

`createApi` con `fakeBaseQuery<ApiError>()`. Cada `queryFn` toma los puertos de `extra` y convierte las
excepciones en un `ApiError` serializable con `toApiError`.

| Endpoint | Tipo | Notas |
|---|---|---|
| `listProducts` | query | Tag `Product` |
| `getLegalTerms` | query | `keepUnusedDataFor` de 30 min; no se persiste |
| `quoteOrder(lines)` | query | Tag `Quote`. Es un `POST`, pero se cachea por líneas como una lectura |
| `getTransaction(id)` | query | El vigilante la refresca; la pantalla de estado solo la lee |
| `lookUpTransaction(query)` | query | «Mi pedido»; sondeo de 5 s mientras siga `PENDING` |

Pagar no es una mutación: es el thunk `payOrder()`, que no recibe argumentos y lee todo del estado.

### Pagar: `payOrder` y la clave de idempotencia

1. `condition`: no corre si ya hay un pago en vuelo (`paying`) o en curso (`current`). Esa es la
   primera defensa contra el doble clic; la segunda es el botón desactivado.
2. Arma la petición con las líneas del checkout, la cotización en caché (su total va como
   `expectedTotalInCents`), la entrega, el token de la tarjeta, las cuotas y los dos tokens de aceptación.
   Si falta algo, o la tarjeta venció, rechaza sin llamar al API.
3. **Regla de la clave.** Calcula la huella del cuerpo: JSON canónico y un hash no criptográfico, que
   sirve para comparar, no para proteger. Si `attempt.fingerprint` coincide, reutiliza `attempt.key`. Si
   no, crea una clave nueva: un UUID v4 con `crypto.getRandomValues`, que también existe fuera de HTTPS, a
   diferencia de `crypto.randomUUID`.
   - El mismo cuerpo siempre lleva la misma clave: un reintento tras una caída de red repite la
     transacción (`200`) en vez de crear otra.
   - Un cuerpo distinto (otro carrito, otra tarjeta, otro total después de `AMOUNT_MISMATCH`) siempre lleva
     una clave nueva: la SPA nunca provoca `IDEMPOTENCY_KEY_REUSED`.
4. **Un intento sin respuesta se resuelve antes que cualquier otro.** Antes de llamar, despacha
   `checkout/attemptStarted` con `{ key, fingerprint, request, inFlight: true }`. El intento se guarda en el
   progreso, con la petición tal cual se envió. `inFlight` vuelve a `false` con cualquier respuesta del
   API, de éxito o de error; con una falla de conexión queda en `true`, porque el backend pudo haber creado
   la transacción. Mientras `inFlight` siga en `true`:
   - «Pagar» reenvía **la misma petición** con la misma clave, sin rearmarla. Así no depende de una
     cotización nueva, que podría dar `OUT_OF_STOCK` por las bolsas que apartó nuestra propia transacción.
   - Al arrancar la app (una recarga o volver a abrir la pestaña), un listener la reenvía solo. Si el
     backend la había creado, responde la misma transacción; si no, la crea ahora, que es lo que la persona
     pidió al pulsar «Pagar». Con `payment.current` lleno, las guardas la llevan al estado del pago.
   - Un cambio en el carrito o en los datos no descarta el intento. Primero se resuelve el anterior, y
     solo después puede salir un cuerpo nuevo con otra clave.
5. Con la respuesta, `payment.current` toma el pago y la pantalla navega con `replace` a `/pago/{id}`. Si
   la transacción ya llegó resuelta, el vigilante la cierra en el acto.
6. Los errores se convierten en un `PayError` (`out-of-stock`, `amount-mismatch`, `invalid-order`,
   `product-not-found`, `key-reused`, `connection`, `card-expired`, `incomplete`, `unexpected`). Una
   respuesta de error del API descarta el intento. Con `amount-mismatch`, la cotización nueva reemplaza la
   de la caché (`upsertQueryData`).

### Vigilante de pagos

Es un listener que arranca con `app/started` (al rehidratar) y con `payOrder.fulfilled`, siempre que haya
`payment.current`. Hay una sola instancia (`cancelActiveListeners`), y sigue funcionando en cualquier
pantalla.

- Repite `getTransaction.initiate(id, { subscribe: false, forceRefetch: true })`: cada segundo durante
  los primeros 15 s desde `startedAt`, y cada 3 s después o tras una falla de red.
- Con un estado final despacha `payment/settled` una sola vez e invalida `Product` y `Quote`.
  - `APPROVED`: si el pago salió del carrito, le resta lo comprado; registra `lastPurchase`; la entrega se
    borra salvo que la persona pidiera recordarla.
  - `DECLINED`, `ERROR` o `VOIDED`: el carrito y la entrega quedan, para reintentar.
  - En todos los casos se limpian `current`, la tarjeta, la aceptación y el intento, y se llena
    `lastSettled` (para el aviso y para saber que el pago era de este navegador).
- Con `TRANSACTION_NOT_FOUND` suelta el pago (`payment/forgotten`).
- `startedAt` es la hora local en que el API respondió. Lo lento se mide contra esa hora y nunca contra
  `createdAt` del servidor, para no depender de que el reloj del teléfono esté bien.

### Persistencia y vencimiento

| Clave | Qué guarda | Vence |
|---|---|---|
| `ladera-store:progress:v1` | `savedAt`, `cart.lines`, `checkout` (origen, entrega, tarjeta, aceptación, intento), `payment` (`current`, `lastSettled`, `lastPurchase`) y `order.query` | A las 24 h todo menos el carrito, que no tiene datos personales. La tarjeta vence antes, con su `expiresAt` |
| `ladera-store:delivery:v1` | Los datos de entrega, solo si la persona marcó «Recordar mis datos de entrega en este dispositivo» | No vence; «Olvidarlos» la borra |
| `ladera-store:fake-db:v1` | La base del API falso, solo en modo `fake` | No vence |

- Un listener guarda después de cada acción que cambie esas slices. Si el almacenamiento falla (modo
  privado o lleno), el flujo sigue en memoria.
- Al arrancar, `loadProgress` valida con Zod. Si lo guardado está corrupto o tiene otra forma, borra la
  clave y arranca limpio; nunca rompe la app.
- Si hay datos recordados y el progreso no trae entrega, se usan con `rememberDelivery: true`.
- `restored` se enciende si el progreso traía un checkout a medias, y muestra el aviso del mockup:
  «Recuperamos tu pedido. Revisa los datos y sigue donde ibas.».

## Rutas y navegación

| Ruta | Qué es | Guardas |
|---|---|---|
| `/` | Catálogo | — |
| `/cafes/:productId` | Detalle | Id desconocido: «Ese café no existe» con enlace al catálogo |
| `/pedido` | «Mi pedido» | — |
| `/pago/:transactionId` | Estado del pago (página) | Transacción inexistente: «No encontramos ese pago.» con enlace al catálogo |
| `/carrito` | Carrito (overlay) | — |
| `/pago/datos` | Tarjeta y entrega (overlay) | Pago en curso → `/pago/{id}`; sin líneas → `/carrito` (o el café, en compra directa) |
| `/pago/resumen` | Resumen (overlay) | Las anteriores; sin entrega, sin tarjeta vigente o sin aceptación → `/pago/datos` |
| `*` | 404 | — |

- `routes = [{ path: '*', element: <AppShell />, errorElement: <CrashScreen /> }]`. `AppShell` dibuja las
  páginas con un `<Routes location={fondo}>` y, si la ruta es un overlay, un segundo `<Routes>` con el
  overlay encima. Mientras hay un overlay, la página de fondo queda `inert`. Es el patrón de modales de
  React Router.
- El fondo de un overlay viaja en `location.state.background` (solo `pathname`), y sobrevive a una
  recarga porque vive en `history.state`. Si se entra por URL sin ese estado, el fondo es el café en una
  compra directa y el catálogo en cualquier otro caso.
- Toda navegación pasa por `useStoreNavigation()` (abrir el carrito, un café, el checkout o el resumen,
  cerrar el overlay, ir a «Mi pedido»), que conserva el fondo. Cerrar los datos vuelve al carrito si el
  pago salió de ahí, o al café en una compra directa.
- Cambiar de página de fondo lleva el scroll arriba. Abrir o cerrar un overlay no lo mueve.
- En `/pago/{id}`, mientras el pago propio esté `PENDING` y todavía no sea lento, `useBlocker` retiene la
  navegación: en los primeros segundos no se sale, como en el mockup. Cuando ya es lento, se ofrecen las
  salidas y el pago sigue en segundo plano.
- La app usa `createBrowserRouter` y las pruebas `createMemoryRouter`, con la misma definición de rutas.

## Flujo y resiliencia

- **Recarga.** La URL dice dónde estás y la persistencia aporta los datos. En `/pago/{id}` el estado sale
  del API por id, aunque el navegador no tenga nada guardado.
- **Doble clic en «Pagar».** El botón se desactiva y `payOrder` no corre dos veces. Aunque salieran dos
  peticiones, llevarían la misma clave.
- **La red se cae al pagar.** Aparece el texto del mockup («No pudimos crear la transacción. Revisa la
  conexión e inténtalo de nuevo.»), y el reintento manda la misma petición con la misma clave. Si el
  backend sí la había creado, responde la misma transacción.
- **Recargar o cerrar mientras se envía el pago.** Al volver, la SPA reenvía sola la petición que quedó sin
  respuesta, con su clave, y lleva al estado del pago.
- **Salir con un pago en curso.** El vigilante lo sigue o lo retoma al volver. Mientras tanto, «Mi pedido»
  lleva un punto en el encabezado («Tienes un pago en proceso»), el carrito muestra la referencia en vez de
  «Pagar», la compra directa se desactiva y las guardas llevan al estado del pago. Cuando se resuelve fuera
  de su página, aparece el aviso del mockup durante 9 s, con «Ver pedido»: «Tu pago LAD-… quedó aprobado.
  Ya estamos preparando tu café.» o «Tu pago LAD-… no se aprobó y no se hizo ningún cobro. Tus cafés siguen
  en el carrito.».
- **Pago lento.** A los 15 s en `PENDING` aparece «Tu pago sigue en proceso», con «Ver el estado en Mi
  pedido» y «Volver a la tienda» (o «Volver a {café}»), como en el mockup.
- **Stock o precio cambiados al pagar.** `OUT_OF_STOCK` ajusta y explica; `AMOUNT_MISMATCH` muestra el total
  nuevo. En los dos casos se paga con una clave nueva y nunca se cobra un total que la persona no vio.
- **Resultado.** Aprobado: cuenta regresiva de 20 s y vuelta a la tienda (o al café de la compra directa)
  con el aviso «Compraste N bolsas de …». Rechazado o con error: «Intentar con otra tarjeta» vuelve a
  `/pago/datos` con la entrega guardada y sin tarjeta.
- **Un enlace viejo.** Abrir `/pago/{id}` de una transacción que no es la del pago actual solo muestra su
  estado (con su propio sondeo si sigue pendiente). No toca el carrito ni hace la cuenta regresiva.
- **El catálogo no carga.** «No pudimos cargar los cafés.» con «Reintentar» y, si hay carrito, «Tu carrito
  sigue guardado.».
- **Un error de render.** `CrashScreen` («Algo salió mal») con un botón para recargar. Lo guardado no se
  pierde.

## Pantallas

Los componentes del mockup (`components/`, `domain/`, `data/` y `styles/`) se portan con sus CSS Modules
y textos. Lo que cambia:

- **Montos en centavos**: `Product.priceInCents` y `formatCOP(cents)`. El resumen dibuja la cotización
  (`Quote`), no un cálculo local. Mientras carga dice «Calculando el total…» y «Pagar» espera.
- **«Mi pedido»**: la referencia nueva (`LAD-7K2Q9DXM4P`) en el ejemplo y en el mensaje de formato: «La
  referencia tiene la forma LAD-7K2Q9DXM4P y te la mostramos al terminar el pago.». Las líneas y los
  precios salen de la transacción, no del catálogo.
- **Estados nuevos del backend**: `VOIDED` («Pago anulado»: «La pasarela anuló el pago y no quedó ningún
  cobro.»), la entrega `ON_HOLD` («Confirmando disponibilidad»: «Tu pago está aprobado. Estamos confirmando
  que tengamos tus bolsas y te contamos en Mi pedido.») y `CANCELLED` («Envío cancelado»).
- **Estado del pago**: la tarjeta sale de la transacción o, si no viene, de lo enmascarado en
  `payment.current`. La ciudad sale de la entrega de la vista pública.
- **Fechas** en `America/Bogota`, sin importar la zona del navegador.
- **Departamentos**: la lista debe ser idéntica a `colombia-regions.constants.ts` del backend (por ejemplo,
  «Bogotá D. C.»). La tarea final la concilia con el OpenAPI.
- **Sin promesas de correo**: una prueba recorre los textos de `src/` y falla si aparece «por correo»,
  «te avisamos» o «te enviaremos».
- **Textos nuevos**, todos en el tono del mockup: «Calculando el total…», «No pudimos calcular el total.»
  con «Reintentar», «El total cambió: ahora es {total}. Revísalo y vuelve a pagar.», «Revisa tus datos de
  entrega e inténtalo de nuevo.», «Ajustamos tu pedido: uno de los cafés ya no está disponible.», «No
  pudimos consultar tu pedido. Revisa la conexión e inténtalo de nuevo.», «Algo salió mal» y los de los
  estados nuevos de arriba.

## Seguridad

- La tarjeta, como en «La pasarela desde el navegador». No hay `console` en `src/` (`no-console` en error).
- El progreso guardado contiene datos personales de entrega, con vencimiento de 24 h. Los datos recordados
  existen solo si la persona los pidió.
- Mismo origen con el API. La CSP de CloudFront es estricta y no tiene `'unsafe-inline'`.
  - El build no tiene nada en línea, y `scripts/check-dist.mjs` lo comprueba en cada `verify`: en
    `index.html` no hay `<script>` sin `src`, ni `<style>`, ni `data:`; en el CSS y el JS generados no hay
    `data:` de fuentes.
  - La CSP debe permitir `connect-src` a la pasarela (ver abajo).
  - Las fuentes se sirven desde el propio sitio (`@fontsource-variable/bricolage-grotesque`), sin terceros.
- Los PDF de los contratos se abren con `target="_blank"` y `rel="noopener noreferrer"`, y solo si son
  `https:`.
- La llave pública es pública por diseño, pero solo entra por variable de entorno: nunca está en el repo.

## Navegadores y móvil

- Objetivo: las dos últimas versiones de Chrome, Edge y Firefox, y Safari en iOS y macOS 16 o superior (el
  objetivo `baseline-widely-available` de Vite 8). No se usan APIs de navegador fuera de ese objetivo.
- Mobile first desde 375 × 667: el carrito ocupa la pantalla completa en móvil y pasa a panel lateral de
  420 px desde 640 px; el modal de datos es una hoja completa en móvil; la grilla tiene 2 columnas y 3
  desde 960 px. Nada se sale a lo ancho (`overflow-x` controlado en `global.css`, como en el mockup).
- Teclado y lectores de pantalla como en el mockup: foco atrapado en los diálogos, Escape para cerrar, foco
  al primer error, `aria-live` en avisos y resultados.

## Pruebas

- **Jest 30 en modo CommonJS.** `@swc/jest` compila TS y TSX a CommonJS. Las razones:
  - El runtime CommonJS de Jest es el estable; el de ESM sigue detrás de `--experimental-vm-modules`.
  - `jest.useFakeTimers`, `jest.spyOn` y `jest.mock` funcionan como dice su documentación.
  - En el frontend nadie consume ESM en Node fuera de las pruebas: Vite empaqueta para el navegador.
  - El costo es compilar los paquetes que solo publican ESM (`react-router` y sus dependencias
    `@remix-run/route-pattern` y `cookie-es`) con una excepción en `transformIgnorePatterns`, la misma
    técnica que ya usa `apps/api`.
  - `import.meta.env` solo aparece en `main.tsx`, que las pruebas no importan.
- **Entorno `jest-fixed-jsdom`**: jsdom con los globales de Node (`Request`, `Response`, `AbortController`,
  `TextEncoder`…), que React Router necesita para navegar. El `fetch` global de las pruebas falla a
  propósito: los adaptadores reciben su `fetch`.
- Pruebas en `test/`, espejo de `src/`, con `@jest/globals` explícito (como el API) y
  `@testing-library/jest-dom/jest-globals`. CSS Modules con `identity-obj-proxy`.
- `coverageThreshold.global` en 80 para las cuatro métricas. `collectCoverageFrom` es `src/**/*.{ts,tsx}`
  menos `main.tsx`, los `.d.ts` y `adapters/http/generated/`.
- Niveles:

| Nivel | Qué prueba | Cómo |
|---|---|---|
| Dominio | Carrito, tarjeta, validación, dinero, fechas, referencia, huella | Unitarias puras |
| Adaptadores | HTTP del API y de la pasarela: URL, cabeceras, cuerpo, centavos, errores por código, tiempos límite, respuestas inválidas | `fetch` inyectado con `Response` reales |
| Dobles | El API falso cumple las reglas del backend (cotización, stock, idempotencia, `AMOUNT_MISMATCH`, enmascarado) | Unitarias con reloj y azar inyectados |
| Store | Slices, selectores, `payOrder`, vigilante, persistencia con vencimiento | Store real con puertos simulados |
| Componentes | Cada componente portado | React Testing Library con props |
| Integración | Las pantallas con rutas, store y dobles: flujo aprobado, rechazado, compra directa, recargas, pago lento, doble clic, caída de red al pagar, enlace viejo | `createMemoryRouter` y `renderApp` |
| Navegador (opcional) | El build con dobles en Chromium, Firefox y WebKit, a 375 × 667 y 1280 × 800, servido con la misma CSP estricta | Playwright contra `vite preview` |

- Los montos se comparan con una expresión que tolera el espacio duro que pone `Intl` (`money('136.000')`).

## Lo que esto le pide al backend y a la infraestructura

- **Backend**:
  - Publicar en el OpenAPI los esquemas de las vistas y la lista de códigos de error.
  - Que la lista de departamentos de `colombia-regions.constants.ts` sea la misma que la del formulario.
  - Que el doble de la pasarela del backend acepte los tokens `tok_fake_<8>_<últimos 4>` y cualquier token
    de aceptación no vacío.
- **Infraestructura (CloudFront)**. Ya está acordado: mismo origen bajo `/api/*`, CSP estricta, la función
  de enlaces profundos para rutas sin punto, y `VITE_PAYMENT_GATEWAY_*` desde los secretos del CI. Además,
  la SPA necesita:
  - Que la caída a `index.html` la haga solo esa función, en el comportamiento de S3, y **no** respuestas
    de error personalizadas de la distribución. Esas también reescribirían los `404` del API
    (`TRANSACTION_NOT_FOUND`) como HTML. Aun así, el adaptador trata una respuesta HTML como
    `invalid-response`, nunca como un dato.
  - `index.html` sin caché, y los recursos con hash, inmutables.
  - En la CSP: `connect-src 'self'` más el origen del sandbox de la pasarela, `font-src 'self'`,
    `img-src 'self'` y `style-src 'self'`.

## Decisiones de diseño (para revisar)

- CommonJS para Jest, con `jest-fixed-jsdom` y los paquetes ESM compilados por swc.
- Zod también en el frontend: respuestas, variables de entorno y localStorage.
- `payOrder` como thunk sin argumentos, no como mutación, para que nada sensible quede en `meta.arg`.
- La clave de idempotencia se reutiliza si y solo si el cuerpo es idéntico (huella guardada con la clave).
- Un intento sin respuesta se reenvía tal cual antes de cualquier otro, y solo al arrancar la app tras una
  recarga. Así una caída a mitad de la petición nunca termina en dos transacciones, ni en una transacción
  que la persona no vea.
- El token de tarjeta se reutiliza como máximo 30 minutos (o hasta su `expires_at`); después se vuelve a
  pedir la tarjeta.
- El vigilante mide lo lento con el reloj local desde que el API respondió, no con `createdAt`.
- El sondeo del vigilante es de 1 s y luego de 3 s (el mockup usaba 0,7 s con su API simulado).
- Valores por defecto según el modo: dobles en desarrollo, adaptadores reales obligatorios en
  `production`, y el build falla si falta configuración.
- `useBlocker` retiene la salida en los primeros 15 s del pago, como hacía el mockup con el hash.
- Los estados `VOIDED`, `ON_HOLD` y `CANCELLED` tienen textos propios, que el mockup no tenía.

## Lo que queda a criterio del constructor

- La estructura interna de cada componente al partirlo para respetar las 300 líneas.
- Los detalles de CSS dentro de los tokens existentes y los tiempos de las animaciones.
- Cómo se organizan los archivos de prueba dentro de `test/`, siempre en espejo de `src/`.
- El hash no criptográfico de la huella, siempre que sea determinista y esté probado.
