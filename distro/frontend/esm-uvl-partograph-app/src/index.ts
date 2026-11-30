import { defineConfigSchema, getAsyncLifecycle } from '@openmrs/esm-framework';
import { configNamespace, configSchema } from './config-schema';

const moduleName = '@madiro/esm-uvl-partograph-app';

const options = {
  featureName: 'uvl-partograph-chart',
  moduleName,
};

export const importTranslation = require.context('../translations', false, /.json$/, 'lazy');

export function startupApp() {
  defineConfigSchema(configNamespace, configSchema);
}

export const partographChart = getAsyncLifecycle(() => import('./partograph/partograph-chart.component'), options);

export const partographActionButton = getAsyncLifecycle(
  () => import('./partograph/partograph-action-button.component'),
  options,
);

export const surveillanceTable = getAsyncLifecycle(() => import('./surveillance/surveillance-table.component'), options);

export const nurseFollowUpTable = getAsyncLifecycle(
  () => import('./nurse-follow-up/nurse-follow-up-table.component'),
  options,
);

export const anaesthesiaChart = getAsyncLifecycle(() => import('./anaesthesia/anaesthesia-chart.component'), options);

export const anaesthesiaActionButton = getAsyncLifecycle(
  () => import('./anaesthesia/anaesthesia-action-button.component'),
  options,
);
