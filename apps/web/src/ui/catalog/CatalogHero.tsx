import type { Product } from '../../domain/catalog';
import { ProductArt } from '../kit/ProductArt';
import styles from './CatalogHero.module.css';

interface Props {
  /** El lote destacado, mientras tenga stock. */
  featured: Product | null;
  onShowCoffees: () => void;
  onOpenProduct: (productId: string) => void;
  onOpenOrder: () => void;
}

/** La portada del catálogo: el título, los accesos y el lote destacado. */
export function CatalogHero({ featured, onShowCoffees, onOpenProduct, onOpenOrder }: Props) {
  return (
    <section className={styles.hero} aria-labelledby="catalog-title">
      <div className={styles.heroText}>
        <h1 id="catalog-title" className={styles.title}>
          Cafés de un solo lote
        </h1>
        <p className={styles.lead}>
          Seis lotes pequeños de fincas colombianas, tostados cada lunes. Cuando un lote se acaba, no vuelve.
        </p>
        <div className={styles.heroActions}>
          <button type="button" className="btn btn-primary" onClick={onShowCoffees}>
            Ver los cafés
          </button>
          <a className="btn btn-ghost" href="#envios">
            Cómo enviamos
          </a>
        </div>
        <p className={styles.orderHint}>
          ¿Ya compraste?{' '}
          <button type="button" onClick={onOpenOrder}>
            Consulta tu pedido
          </button>{' '}
          con la referencia y tu correo.
        </p>
      </div>

      {featured && (
        <article className={styles.featured} aria-labelledby="featured-name">
          <div className={styles.featuredArt}>
            <ProductArt
              name={featured.name}
              image={featured.image}
              lot={featured.lot}
              stock={featured.stock}
              lotSize={featured.lotSize}
            />
          </div>
          <div className={styles.featuredInfo}>
            <span className={styles.featuredChip}>Edición limitada</span>
            <h2 id="featured-name" className={styles.featuredName}>
              {featured.name}, {featured.region}
            </h2>
            <p className={styles.featuredText}>{featured.description}</p>
            <p className={styles.featuredStock}>
              Quedan {featured.stock} de {featured.lotSize} bolsas del lote {featured.lot}.
            </p>
            <button
              type="button"
              className={styles.featuredCta}
              onClick={() => {
                onOpenProduct(featured.id);
              }}
            >
              Ver el lote
            </button>
          </div>
        </article>
      )}
    </section>
  );
}
