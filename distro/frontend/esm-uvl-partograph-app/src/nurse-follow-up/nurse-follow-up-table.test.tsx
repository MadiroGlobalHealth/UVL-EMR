import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { useConfig, useOpenmrsFetchAll } from '@openmrs/esm-framework';
import i18next from 'i18next';
import en from '../../translations/en.json';
import type { NurseFollowUpConfig } from '../config-schema';
import NurseFollowUpTable from './nurse-follow-up-table.component';
import { nurseFollowUpUrl, toNurseFollowUpTable, type NurseFollowUpEncounter } from './nurse-follow-up.resource';

const i18n = vi.hoisted(() => ({ instance: undefined as any }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (...args: Array<any>) => i18n.instance.t(...args),
    i18n: { language: i18n.instance.language },
  }),
}));

beforeAll(async () => {
  i18n.instance = i18next.createInstance();
  await i18n.instance.init({ lng: 'en', resources: { en: { translation: en } } });
});

const mockUseConfig = vi.mocked(useConfig);
const mockUseOpenmrsFetchAll = vi.mocked(useOpenmrsFetchAll);

// Synthetic configuration and values: no real concept, patient or staff data.
const nurseFollowUp: NurseFollowUpConfig = {
  encounterTypeUuid: 'follow-up-type',
  formUuids: ['nurse-form'],
  timePointConcept: 'time-point',
  rowConcepts: ['bp-left', 'bp-right', 'respiratory-rate', 'spo2', 'temperature'],
  memberConcepts: ['systolic', 'diastolic'],
  gapHours: 72,
};

const obs = (concept: string, display: string, value: unknown) => ({ concept: { uuid: concept, display }, value });

const bp = (group: string, display: string, systolic?: number, diastolic?: number) => ({
  ...obs(group, display, null),
  groupMembers: [
    // The server does not keep the form's order
    ...(diastolic !== undefined ? [obs('diastolic', 'Diastolic', diastolic)] : []),
    ...(systolic !== undefined ? [obs('systolic', 'Systolic', systolic)] : []),
  ],
});

const encounter = (
  uuid: string,
  encounterDatetime: string,
  values: Array<ReturnType<typeof obs>>,
  form = 'nurse-form',
): NurseFollowUpEncounter => ({
  uuid,
  encounterDatetime,
  encounterType: { uuid: 'follow-up-type' },
  form: { uuid: form },
  obs: values,
});

const encounters: Array<NurseFollowUpEncounter> = [
  encounter('morning', '2026-11-27T07:00:00.000+0000', [
    obs('time-point', 'Time point', { uuid: 'morning-answer', display: 'Matin' }),
    bp('bp-left', 'BP left arm', 150, 95),
    bp('bp-right', 'BP right arm', 145, 90),
    obs('respiratory-rate', 'Respiratory rate', 22),
    obs('spo2', 'SpO2', 91),
    obs('therapeutic', 'Therapeutic', 'free text'),
  ]),
  encounter('evening', '2026-11-27T18:00:00.000+0000', [
    obs('time-point', 'Time point', { uuid: 'evening-answer', display: 'Soir' }),
    bp('bp-left', 'BP left arm', 130, 85),
    bp('bp-right', 'BP right arm', undefined, 80),
    obs('temperature', 'Temperature', 37.8),
  ]),
  // The doctor's follow-up shares the encounter type
  encounter('doctor', '2026-11-27T12:00:00.000+0000', [obs('temperature', 'Temperature', 39)], 'doctor-form'),
];

describe('toNurseFollowUpTable', () => {
  it("keeps each arm's blood pressure on its own row, written systolic / diastolic", () => {
    const table = toNurseFollowUpTable(encounters, nurseFollowUp);

    expect(table.columns.map((column) => column.uuid)).toEqual(['evening', 'morning']);
    expect(table.columns.map((column) => column.values['bp-left'])).toEqual(['130 / 85', '150 / 95']);
    expect(table.columns.map((column) => column.values['bp-right'])).toEqual(['-- / 80', '145 / 90']);
    expect(table.columns.map((column) => column.timePoint)).toEqual(['Soir', 'Matin']);
  });

  it("leaves out the doctor's form, unconfigured concepts and rows with no value", () => {
    const table = toNurseFollowUpTable(encounters, nurseFollowUp);

    expect(table.columns.some((column) => column.uuid === 'doctor')).toBe(false);
    expect(table.rows).toEqual([
      { concept: 'bp-left', label: 'BP left arm' },
      { concept: 'bp-right', label: 'BP right arm' },
      { concept: 'respiratory-rate', label: 'Respiratory rate' },
      { concept: 'spo2', label: 'SpO2' },
      { concept: 'temperature', label: 'Temperature' },
    ]);
    expect(toNurseFollowUpTable(encounters.slice(0, 1), nurseFollowUp).rows.map((row) => row.concept)).toEqual([
      'bp-left',
      'bp-right',
      'respiratory-rate',
      'spo2',
    ]);
  });

  it('keeps only the current stay and drops encounters of another type', () => {
    const table = toNurseFollowUpTable(
      [
        ...encounters,
        encounter('previous-stay', '2026-10-01T07:00:00.000+0000', [obs('spo2', 'SpO2', 97)]),
        { ...encounter('other-type', '2026-11-27T09:00:00.000+0000', [obs('spo2', 'SpO2', 99)]), encounterType: { uuid: 'x' } },
      ],
      nurseFollowUp,
    );

    expect(table.columns.map((column) => column.uuid)).toEqual(['evening', 'morning']);
    expect(table.earlierCount).toBe(1);
  });
});

describe('a misconfigured form uuid', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns when only other forms' encounters hold configured readings, and not when the card shows", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    toNurseFollowUpTable(encounters, nurseFollowUp);
    expect(warn).not.toHaveBeenCalled();

    const table = toNurseFollowUpTable(encounters, { ...nurseFollowUp, formUuids: ['wrong-uuid'] });
    expect(table.columns).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('nurse-form');
  });
});

describe('nurseFollowUpUrl', () => {
  it('asks for the form and the groups with their members, and nothing without an encounter type', () => {
    const url = nurseFollowUpUrl('patient-uuid', 'follow-up-type');
    expect(url).toContain('form:(uuid)');
    expect(url).toContain('groupMembers:(uuid,concept:(uuid,display),value,formFieldPath)');
    expect(nurseFollowUpUrl('patient-uuid', '')).toBeNull();
  });
});

describe('NurseFollowUpTable', () => {
  const withData = (data: Array<NurseFollowUpEncounter>, config: Partial<NurseFollowUpConfig> = {}) => {
    mockUseConfig.mockReturnValue({ nurseFollowUp: { ...nurseFollowUp, ...config } });
    mockUseOpenmrsFetchAll.mockReturnValue({ data, isLoading: false, error: undefined } as any);
  };

  it('renders nothing for a patient without a nurse follow-up form', () => {
    withData([encounters[2]]);
    const { container } = render(<NurseFollowUpTable patientUuid="patient-uuid" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing without an encounter type configured', () => {
    withData(encounters, { encounterTypeUuid: '' });
    const { container } = render(<NurseFollowUpTable patientUuid="patient-uuid" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows one column per form, newest first, and one row per reading', () => {
    withData(encounters);
    render(<NurseFollowUpTable patientUuid="patient-uuid" />);

    expect(screen.getByText('Inpatient follow-up (nurse)')).toBeInTheDocument();
    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Time point', 'Soir27/11 18:00', 'Matin27/11 07:00']);

    const rows = screen.getAllByRole('row').map((row) =>
      within(row)
        .queryAllByRole('cell')
        .map((cell) => cell.textContent),
    );
    expect(rows.slice(1)).toEqual([
      ['BP left arm', '130 / 85', '150 / 95'],
      ['BP right arm', '-- / 80', '145 / 90'],
      ['Respiratory rate', '--', '22'],
      ['SpO2', '--', '91'],
      ['Temperature', '37.8', '--'],
    ]);
  });

  describe('in a French session', () => {
    beforeAll(async () => {
      await i18n.instance.changeLanguage('fr');
    });
    afterEach(async () => {
      await i18n.instance.changeLanguage('en');
    });

    it('writes decimals with a comma', () => {
      withData(encounters);
      render(<NurseFollowUpTable patientUuid="patient-uuid" />);

      const temperature = screen.getAllByRole('row').find((row) => row.textContent?.startsWith('Temperature'));
      expect(within(temperature).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
        'Temperature',
        '37,8',
        '--',
      ]);
    });
  });
});
