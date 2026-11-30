import styles from './StepIndicator.module.css';
import { cx } from './class-names';

const STEPS = ['Tarjeta', 'Entrega', 'Resumen', 'Pago'] as const;

interface Props {
  current: 1 | 2 | 3 | 4;
  tone?: 'light' | 'dark';
}

export function StepIndicator({ current, tone = 'light' }: Props) {
  return (
    <ol
      className={cx(styles.steps, tone === 'dark' ? styles.dark : undefined)}
      aria-label={`Paso ${current} de ${STEPS.length}`}
    >
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < current ? styles.done : n === current ? styles.current : undefined;
        return (
          <li key={label} className={state} aria-current={n === current ? 'step' : undefined}>
            <span className={styles.bar} />
            <span className={styles.label}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
