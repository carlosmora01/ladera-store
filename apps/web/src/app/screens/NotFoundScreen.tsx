import type { ReactElement } from 'react';

import { NotFound } from '../../ui/catalog/NotFound';
import { useStoreNavigation } from '../navigation';

export function NotFoundScreen(): ReactElement {
  const navigation = useStoreNavigation();
  return (
    <NotFound
      title="No encontramos esa página."
      actionLabel="Ver los cafés"
      onAction={navigation.goToCatalog}
    />
  );
}
