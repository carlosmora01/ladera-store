import styles from './CrashScreen.module.css';

interface Props {
  onReload: () => void;
}

export function CrashScreen({ onReload }: Props) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Algo salió mal</h1>
      <p className={styles.text}>
        Tu carrito y tus datos siguen guardados. Recarga la página para volver a la tienda.
      </p>
      <button type="button" className="btn btn-primary" onClick={onReload}>
        Recargar la página
      </button>
    </main>
  );
}
