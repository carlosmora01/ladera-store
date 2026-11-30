// Cuerpos de ejemplo para Swagger UI. Los tokens salen de la pasarela: con estos, el cobro se rechaza.
const items = [{ productId: 'tipica-sierra-nevada', quantity: 1 }];

export const QUOTE_EXAMPLES = {
  oneBag: { summary: 'One bag', value: { items } },
};

export const PLACE_ORDER_EXAMPLES = {
  oneBag: {
    summary: 'One bag; replace the three tokens with the ones from the gateway',
    value: {
      items,
      expectedTotalInCents: 5_990_000,
      customer: { fullName: 'Jose Perez', email: 'jose.perez@example.com', phone: '3001234567' },
      shipping: { address: 'Calle 10 # 43-20', city: 'Medellín', region: 'Antioquia' },
      payment: {
        cardToken: 'card-token',
        installments: 1,
        acceptanceToken: 'acceptance-token',
        personalAuthToken: 'personal-auth-token',
      },
    },
  },
};

export const LOOK_UP_EXAMPLES = {
  byReference: {
    summary: 'The reference and the email of an order',
    value: { reference: 'LAD-7K2Q9DXM4P', email: 'jose.perez@example.com' },
  },
};
