import { BrandLogo } from './BrandLogo';
import styles from './StoreFooter.module.css';
import { Wordmark } from './Wordmark';

interface Props {
  onOpenOrder: () => void;
  /** El envío ya formateado (p. ej. "$ 9.000"). */
  deliveryFeeText: string;
}

export function StoreFooter({ onOpenOrder, deliveryFeeText }: Props) {
  return (
    <>
      <section id="envios" className={styles.perks} aria-label="Cómo compramos y enviamos">
        <ul>
          <li>
            <TruckIcon />
            <div>
              <strong>Envío a toda Colombia</strong>
              <span>{deliveryFeeText} por pedido. Llega en 2 a 4 días hábiles.</span>
            </div>
          </li>
          <li>
            <RoastIcon />
            <div>
              <strong>Tostado cada lunes</strong>
              <span>Despachamos el café con menos de una semana de tostado.</span>
            </div>
          </li>
          <li>
            <ShieldIcon />
            <div>
              <strong>Pago seguro con tarjeta</strong>
              <span>Visa y Mastercard, hasta en 36 cuotas.</span>
            </div>
          </li>
        </ul>
      </section>

      <footer id="nosotros" className={styles.footer}>
        <div className={styles.wrap}>
          <div className={styles.inner}>
            <div className={styles.about}>
              <Wordmark />
              <p>
                Tostadores de café de especialidad en Medellín. Compramos lotes pequeños directamente a las
                fincas y los pagamos por encima del precio de bolsa.
              </p>
            </div>
            <div className={styles.col}>
              <h2>Ayuda</h2>
              <button type="button" className={styles.footLink} onClick={onOpenOrder}>
                Consulta tu pedido
              </button>
              <a href="#envios">Envíos y tiempos</a>
            </div>
            <div className={styles.col}>
              <h2>Contacto</h2>
              <a href="mailto:hola@example.com">hola@example.com</a>
              <span>Medellín, Colombia</span>
              <span>Lunes a viernes, 8:00 a 17:00</span>
            </div>
            <div className={styles.col}>
              <h2>Medios de pago</h2>
              <div className={styles.payments}>
                <span className={styles.payLogo}>
                  <BrandLogo brand="VISA" />
                </span>
                <span className={styles.payLogo}>
                  <BrandLogo brand="MASTERCARD" />
                </span>
              </div>
              <span>Pagos procesados por una pasarela certificada.</span>
            </div>
          </div>
          <p className={styles.legal}>© 2026 Ladera Tostadores. Hecho en Colombia.</p>
        </div>
      </footer>
    </>
  );
}

function TruckIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 6.5h10v9H3zM13 9.5h4l3 3v3h-7" />
      <circle cx="7" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </svg>
  );
}

function RoastIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <ellipse cx="12" cy="12" rx="5.5" ry="8" transform="rotate(35 12 12)" />
      <path d="M8.5 17.5c2-2.5 1.5-4.5 3.5-6.5s3.5-2 4-5" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3l7 3v5.5c0 4.3-3 7.7-7 9.5-4-1.8-7-5.2-7-9.5V6z" />
      <path d="M9 12l2.2 2.2L15.5 10" />
    </svg>
  );
}
