/** Con estos tokens los controladores reciben lo que arma la composición (`@Inject(TOKENS.x)`). */
export const TOKENS = {
  container: Symbol('Container'),
  catalog: Symbol('Catalog'),
  checkout: Symbol('Checkout'),
} as const;
