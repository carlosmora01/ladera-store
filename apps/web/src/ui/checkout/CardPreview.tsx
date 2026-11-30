import { detectBrand, onlyDigits } from '../../domain/card';
import { BrandLogo } from '../kit/BrandLogo';
import { cx } from '../kit/class-names';
import styles from './CardPreview.module.css';

interface Props {
  number: string;
  holder: string;
  expiry: string;
  cvcLength: number;
  flipped: boolean;
}

/** Tarjeta que se arma mientras se escribe. Se voltea al escribir el CVC. */
export function CardPreview({ number, holder, expiry, cvcLength, flipped }: Props) {
  const brand = detectBrand(number);
  const digits = onlyDigits(number).padEnd(16, '•').slice(0, 16);
  const groups = digits.match(/.{1,4}/g) ?? [];
  const tone = brand === 'VISA' ? styles.visa : brand === 'MASTERCARD' ? styles.mastercard : styles.neutral;

  return (
    <div className={styles.scene} aria-hidden="true">
      <div className={cx(styles.card, flipped ? styles.flipped : undefined)}>
        <div className={cx(styles.face, styles.front, tone)}>
          <div className={styles.top}>
            <span className={styles.chip} />
            {brand !== 'UNKNOWN' && <BrandLogo brand={brand} tone="light" className={styles.logo} />}
          </div>
          <p className={styles.number}>
            {groups.map((group, i) => (
              <span key={i}>{group}</span>
            ))}
          </p>
          <div className={styles.bottom}>
            <p className={styles.holder}>{holder.trim() || 'Nombre en la tarjeta'}</p>
            <p className={styles.expiry}>{expiry || 'MM/AA'}</p>
          </div>
        </div>
        <div className={cx(styles.face, styles.back, tone)}>
          <span className={styles.stripe} />
          <div className={styles.signature}>
            <span className={styles.cvc}>{'•'.repeat(cvcLength).padEnd(3, '_')}</span>
          </div>
          <p className={styles.backNote}>Código de seguridad</p>
        </div>
      </div>
    </div>
  );
}
