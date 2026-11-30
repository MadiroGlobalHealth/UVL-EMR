import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@carbon/react';
import { CardHeader, ErrorState, useConfig, usePatient } from '@openmrs/esm-framework';
import dayjs from 'dayjs';
import { configNamespace, type PartographConfig } from '../config-schema';
import { formatDecimal } from '../surveillance/surveillance.resource';
import { useNurseFollowUpForm } from './nurse-follow-up-form';
import { type NurseFollowUpTableData, useNurseFollowUp } from './nurse-follow-up.resource';
import styles from '../surveillance/surveillance-table.scss';

interface NurseFollowUpTableProps {
  patientUuid: string;
}

/** i18next escapes interpolated values for HTML by default; React escapes them already. */
const unescaped = { interpolation: { escapeValue: false } };

/**
 * The readings of the patient's inpatient follow-up by the nurse (blood pressure of each arm,
 * respiratory rate, SpO2, temperature) for the current stay: one column per saved form, newest
 * first, headed by its time point (Matin, Midi, Soir) and time (#977). Renders nothing for a patient
 * without one, and nothing while they load, so the summary dashboard does not show an empty card
 * on every chart.
 *
 * Labels and warning limits come from the form itself (#988): a value outside the limits the form
 * warns about is highlighted. The table reloads when the patient chart saves a form (#988).
 */
const NurseFollowUpTable: React.FC<NurseFollowUpTableProps> = ({ patientUuid }) => {
  const { t, i18n } = useTranslation();
  // Read from its own namespace, not the module's: see configNamespace.
  const { nurseFollowUp } = useConfig<PartographConfig>({ externalModuleName: configNamespace });
  const { patient: fhirPatient } = usePatient(patientUuid);
  const patient = useMemo(
    () => (fhirPatient ? { birthDate: fhirPatient.birthDate, gender: fhirPatient.gender } : undefined),
    [fhirPatient],
  );
  const { form, isLoading: isLoadingForm } = useNurseFollowUpForm(nurseFollowUp?.formUuids, i18n?.language);
  const { table, error, isLoading } = useNurseFollowUp(patientUuid, nurseFollowUp, form, patient);
  const title = t('nurseFollowUp', 'Inpatient follow-up (nurse)');

  // Without the form (not readable), the table still shows, with the concepts' names and no highlight
  if (!nurseFollowUp?.encounterTypeUuid || isLoading || isLoadingForm) {
    return null;
  }
  if (error) {
    return <ErrorState error={error} headerTitle={title} />;
  }
  if (!table?.columns.length || !table.rows.length) {
    return null;
  }
  return <NurseFollowUpCard title={title} table={table} />;
};

const NurseFollowUpCard: React.FC<{ title: string; table: NurseFollowUpTableData }> = ({ title, table }) => {
  const { t, i18n } = useTranslation();
  const { columns, rows, earlierCount } = table;
  const anyWarning = columns.some((column) => Object.keys(column.warnings).length > 0);

  return (
    <div className={styles.widgetCard}>
      <CardHeader title={title}>
        <span />
      </CardHeader>
      <div className={styles.content}>
        {earlierCount > 0 ? (
          <p className={styles.note}>
            {t('earlierNurseFollowUp', '{{count}} earlier forms (previous stay) are not shown', {
              count: earlierCount,
              ...unescaped,
            })}
          </p>
        ) : null}
        {anyWarning ? (
          <p className={styles.note}>
            {t('nurseFollowUpWarningsNote', 'Values in red are outside the limits the form warns about.')}
          </p>
        ) : null}
        <div className={styles.tableWrapper}>
          <Table size="sm" useZebraStyles={false} aria-label={title}>
            <TableHead>
              <TableRow>
                <TableHeader>{t('timePoint', 'Time point')}</TableHeader>
                {columns.map((column) => (
                  <TableHeader key={column.uuid}>
                    <span className={styles.timePoint}>{column.timePoint ?? '--'}</span>
                    <span className={styles.time}>{dayjs(column.time).format('DD/MM HH:mm')}</span>
                  </TableHeader>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.concept}>
                  <TableCell className={styles.rowLabel}>{row.label}</TableCell>
                  {columns.map((column) => {
                    const warnings = column.warnings[row.concept];
                    return (
                      <TableCell
                        key={column.uuid}
                        className={warnings ? styles.abnormal : undefined}
                        title={warnings ? warnings.join('\n') : undefined}
                      >
                        {column.values[row.concept] !== undefined
                          ? formatDecimal(column.values[row.concept], i18n?.language)
                          : '--'}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
};

export default NurseFollowUpTable;
