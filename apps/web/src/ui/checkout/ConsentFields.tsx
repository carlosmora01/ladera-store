import type { ReactNode } from 'react';

import type { LegalTerms } from '../../domain/checkout';
import { cx } from '../kit/class-names';
import styles from './ConsentFields.module.css';

interface RowProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  children: ReactNode;
}

export function CheckboxRow({ id, checked, onChange, error, children }: RowProps) {
  return (
    <div className={cx(styles.terms, error ? styles.termsInvalid : undefined)}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        aria-invalid={error !== undefined}
        aria-describedby={error ? `${id}-msg` : undefined}
      />
      <label htmlFor={id}>{children}</label>
      {error && (
        <p id={`${id}-msg`} className={styles.termsError}>
          {error}
        </p>
      )}
    </div>
  );
}

const isHttps = (href: string): boolean => {
  try {
    return new URL(href).protocol === 'https:';
  } catch {
    return false;
  }
};

/** Enlace al PDF del contrato; texto plano mientras carga o si no es https. */
function DocLink({ href, children }: { href: string | undefined; children: ReactNode }) {
  if (href === undefined || !isHttps(href)) return <span className={styles.docPending}>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="visually-hidden"> (se abre en otra pestaña)</span>
    </a>
  );
}

interface Props {
  legal: LegalTerms | null;
  legalError: boolean;
  onRetryLegal: () => void;
  acceptedPolicy: boolean;
  onPolicyChange: (checked: boolean) => void;
  policyError: string | undefined;
  acceptedData: boolean;
  onDataChange: (checked: boolean) => void;
  dataError: string | undefined;
}

export function ConsentFields({
  legal,
  legalError,
  onRetryLegal,
  acceptedPolicy,
  onPolicyChange,
  policyError,
  acceptedData,
  onDataChange,
  dataError,
}: Props) {
  return (
    <fieldset className={styles.consents}>
      <legend className="visually-hidden">Contratos de la pasarela de pagos</legend>
      <CheckboxRow id="terms-policy" checked={acceptedPolicy} onChange={onPolicyChange} error={policyError}>
        Acepto el <DocLink href={legal?.endUserPolicy.permalink}>reglamento de uso</DocLink> de la pasarela de
        pagos.
      </CheckboxRow>
      <CheckboxRow id="terms-data" checked={acceptedData} onChange={onDataChange} error={dataError}>
        Autorizo el{' '}
        <DocLink href={legal?.personalDataAuth.permalink}>tratamiento de mis datos personales</DocLink>.
      </CheckboxRow>
      {legalError && (
        <p className={styles.legalError} role="alert">
          No pudimos cargar los contratos.{' '}
          <button type="button" onClick={onRetryLegal}>
            Reintentar
          </button>
        </p>
      )}
    </fieldset>
  );
}
