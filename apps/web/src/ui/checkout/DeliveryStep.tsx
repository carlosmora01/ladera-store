import { onlyDigits } from '../../domain/card';
import type { LegalTerms } from '../../domain/checkout';
import { CITIES, REGIONS, canonicalCity, regionForCity } from '../../domain/places';
import { Field, fieldInputClass, fieldPrefixClass } from '../kit/Field';
import { CheckboxRow, ConsentFields } from './ConsentFields';
import styles from './DeliveryStep.module.css';
import type { CheckoutForm } from './use-checkout-form';

interface Props {
  form: CheckoutForm;
  legal: LegalTerms | null;
  legalError: boolean;
  onRetryLegal: () => void;
}

const describedBy = (id: string, error: string | undefined) => (error ? `${id}-msg` : undefined);

/** "3001234567" -> "300 123 4567" */
function formatPhone(raw: string): string {
  const digits = onlyDigits(raw).slice(0, 10);
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)].filter(Boolean).join(' ');
}

export function DeliveryStep({ form, legal, legalError, onRetryLegal }: Props) {
  const { delivery, updateDelivery, deliveryError, touch } = form;
  const nameError = deliveryError('fullName');
  const emailError = deliveryError('email');
  const phoneError = deliveryError('phone');
  const addressError = deliveryError('address');
  const cityError = deliveryError('city');
  const regionError = deliveryError('region');

  return (
    <>
      <Field id="d-name" label="Nombre y apellido" error={nameError}>
        <input
          id="d-name"
          className={fieldInputClass}
          autoComplete="name"
          placeholder=" "
          value={delivery.fullName}
          onChange={(event) => {
            updateDelivery('fullName', event.target.value);
          }}
          onBlur={() => {
            touch('delivery.fullName');
          }}
          aria-invalid={nameError !== undefined}
          aria-describedby={describedBy('d-name', nameError)}
        />
      </Field>

      <Field id="d-email" label="Correo electrónico" error={emailError}>
        <input
          id="d-email"
          className={fieldInputClass}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="nombre@example.com"
          value={delivery.email}
          onChange={(event) => {
            updateDelivery('email', event.target.value);
          }}
          onBlur={() => {
            touch('delivery.email');
          }}
          aria-invalid={emailError !== undefined}
          aria-describedby={describedBy('d-email', emailError)}
        />
      </Field>

      <Field id="d-phone" label="Celular" error={phoneError}>
        <input
          id="d-phone"
          className={fieldInputClass}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="300 123 4567"
          value={delivery.phone}
          maxLength={12}
          onChange={(event) => {
            updateDelivery('phone', formatPhone(event.target.value));
          }}
          onBlur={() => {
            touch('delivery.phone');
          }}
          aria-invalid={phoneError !== undefined}
          aria-describedby={describedBy('d-phone', phoneError)}
          style={{ paddingLeft: 50 }}
        />
        <span className={fieldPrefixClass} aria-hidden="true">
          +57
        </span>
      </Field>

      <div className={styles.addressPair}>
        <Field id="d-address" label="Dirección" error={addressError}>
          <input
            id="d-address"
            className={fieldInputClass}
            autoComplete="address-line1"
            placeholder="Carrera 43A # 7-50"
            value={delivery.address}
            onChange={(event) => {
              updateDelivery('address', event.target.value);
            }}
            onBlur={() => {
              touch('delivery.address');
            }}
            aria-invalid={addressError !== undefined}
            aria-describedby={describedBy('d-address', addressError)}
          />
        </Field>
        <Field id="d-detail" label="Apto (opcional)">
          <input
            id="d-detail"
            className={fieldInputClass}
            autoComplete="address-line2"
            placeholder="Torre 2, 302"
            value={delivery.addressDetail}
            onChange={(event) => {
              updateDelivery('addressDetail', event.target.value);
            }}
          />
        </Field>
      </div>

      <div className={styles.pair}>
        <Field id="d-city" label="Ciudad" error={cityError}>
          <input
            id="d-city"
            className={fieldInputClass}
            autoComplete="address-level2"
            list="city-options"
            placeholder="Medellín"
            value={delivery.city}
            onChange={(event) => {
              const city = event.target.value;
              const region = regionForCity(city);
              form.setDelivery((current) => ({ ...current, city, region: region ?? current.region }));
            }}
            onBlur={() => {
              const canonical = canonicalCity(delivery.city);
              if (canonical && canonical !== delivery.city) updateDelivery('city', canonical);
              touch('delivery.city');
            }}
            aria-invalid={cityError !== undefined}
            aria-describedby={describedBy('d-city', cityError)}
          />
          <datalist id="city-options">
            {CITIES.map((city) => (
              <option key={city} value={city} />
            ))}
          </datalist>
        </Field>
        <Field id="d-region" label="Departamento" error={regionError} float="always">
          <select
            id="d-region"
            className={fieldInputClass}
            autoComplete="address-level1"
            value={delivery.region}
            onChange={(event) => {
              updateDelivery('region', event.target.value);
            }}
            onBlur={() => {
              touch('delivery.region');
            }}
            aria-invalid={regionError !== undefined}
            aria-describedby={describedBy('d-region', regionError)}
          >
            <option value="">Elige</option>
            {REGIONS.map((region) => (
              <option key={region}>{region}</option>
            ))}
          </select>
        </Field>
      </div>

      <CheckboxRow id="d-remember" checked={form.remember} onChange={form.setRemember}>
        Recordar mis datos de entrega en este dispositivo
      </CheckboxRow>

      <ConsentFields
        legal={legal}
        legalError={legalError}
        onRetryLegal={onRetryLegal}
        acceptedPolicy={form.acceptedPolicy}
        onPolicyChange={form.setAcceptedPolicy}
        policyError={form.policyError}
        acceptedData={form.acceptedData}
        onDataChange={form.setAcceptedData}
        dataError={form.dataError}
      />
    </>
  );
}
