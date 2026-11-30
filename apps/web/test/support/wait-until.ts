/** Espera, con temporizadores reales, a que se cumpla una condición. */
export async function waitUntil(condition: () => boolean, timeoutMs = 2_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('waitUntil: the condition was not met in time');
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 2);
    });
  }
}
