import type { ReconcileSummary } from './reconcile-handler.types.js';

/** La línea en formato EMF de CloudWatch con el resumen de una ronda, ceros incluidos. */
export function reconcileMetricLine(stage: string, summary: ReconcileSummary, timestamp: number): string {
  return JSON.stringify({
    _aws: {
      Timestamp: timestamp,
      CloudWatchMetrics: [
        {
          Namespace: 'LaderaStore',
          Dimensions: [['Stage']],
          Metrics: [
            { Name: 'PendingChecked', Unit: 'Count' },
            { Name: 'PendingSettled', Unit: 'Count' },
            { Name: 'PendingAlerts', Unit: 'Count' },
          ],
        },
      ],
    },
    Stage: stage,
    PendingChecked: summary.checked,
    PendingSettled: summary.settled,
    PendingAlerts: summary.alerts,
  });
}
