import styles from './QuantityStepper.module.css';

interface Props {
  value: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label?: string;
}

export function QuantityStepper({
  value,
  max,
  onChange,
  disabled = false,
  label = 'Cantidad de bolsas',
}: Props) {
  return (
    <div className={styles.stepper} role="group" aria-label={label}>
      <button
        type="button"
        className={styles.btn}
        onClick={() => {
          onChange(value - 1);
        }}
        disabled={disabled || value <= 1}
        aria-label="Quitar una bolsa"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8h10" />
        </svg>
      </button>
      <output className={styles.value} aria-live="polite">
        {value}
      </output>
      <button
        type="button"
        className={styles.btn}
        onClick={() => {
          onChange(value + 1);
        }}
        disabled={disabled || value >= max}
        aria-label="Agregar una bolsa"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8h10M8 3v10" />
        </svg>
      </button>
    </div>
  );
}
