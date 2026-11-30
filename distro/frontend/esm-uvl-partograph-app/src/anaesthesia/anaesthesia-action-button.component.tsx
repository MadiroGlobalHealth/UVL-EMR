import React, { type ComponentProps, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionMenuButton2, ChartLineIcon, useConfig } from '@openmrs/esm-framework';
import {
  type PatientChartWorkspaceActionButtonProps,
  useActionMenuButtonLaunchProps,
} from '@openmrs/esm-patient-common-lib';
import { configNamespace, type PartographConfig } from '../config-schema';
import { encounterToContinue, notifyAnaesthesiaSaved, useAnaesthesiaReadings } from './anaesthesia.resource';

/** Registered in routes.json, in the window of the same name. */
export const anaesthesiaReadingWorkspace = 'uvl-anaesthesia-reading-workspace';

/**
 * The "Anaesthesia" button of the patient chart's side panel: opens the anaesthesia form
 * (`anaesthesia.readingFormUuid`) in the patient forms app's form entry workspace, as the partograph
 * button does, and tells the chart to reload when the reading is saved. A form that holds several
 * readings (`readingsPerForm`, the Anaesthesia Monitoring form's twelve rows) is reopened on the
 * current operation's encounter while it has a free row, so the next reading is added to the same
 * record (#979); the readings are fetched with the chart's own request.
 *
 * This button uses the patient chart store and must only be used within the patient chart.
 */
const AnaesthesiaActionButton: React.FC<PatientChartWorkspaceActionButtonProps> = ({ groupProps }) => {
  const { t } = useTranslation();
  const { anaesthesia } = useConfig<PartographConfig>({ externalModuleName: configNamespace });
  const readingFormUuid = anaesthesia?.readingFormUuid;
  const title = t('anaesthesiaMonitoring', 'Anaesthesia monitoring');
  const patientUuid = groupProps?.patientUuid;
  const continues = Boolean(readingFormUuid) && anaesthesia?.readingsPerForm > 1;
  const { encounters } = useAnaesthesiaReadings(continues ? patientUuid : null, anaesthesia);
  const encounterUuid = continues ? encounterToContinue(encounters, anaesthesia) : undefined;

  const workspaceProps = useMemo(
    () => ({
      form: { uuid: readingFormUuid, name: title, display: title },
      ...(encounterUuid ? { encounterUuid } : {}),
      handlePostResponse: () => notifyAnaesthesiaSaved(patientUuid),
    }),
    [readingFormUuid, title, patientUuid, encounterUuid],
  );
  const launchProps = useActionMenuButtonLaunchProps(groupProps, anaesthesiaReadingWorkspace, workspaceProps);

  if (!readingFormUuid) {
    return null;
  }
  return (
    <ActionMenuButton2
      icon={(props: ComponentProps<typeof ChartLineIcon>) => <ChartLineIcon {...props} />}
      label={t('anaesthesia', 'Anaesthesia')}
      {...launchProps}
    />
  );
};

export default AnaesthesiaActionButton;
