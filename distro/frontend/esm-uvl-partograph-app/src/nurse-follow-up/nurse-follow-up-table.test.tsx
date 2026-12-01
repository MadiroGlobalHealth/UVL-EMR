import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { openmrsFetch, useConfig, usePatient } from '@openmrs/esm-framework';
import i18next from 'i18next';
import { mutate, SWRConfig } from 'swr';
import en from '../../translations/en.json';
import fr from '../../translations/fr.json';
import type { NurseFollowUpConfig } from '../config-schema';
import NurseFollowUpTable from './nurse-follow-up-table.component';
import { questionKey, readFormSchema, warningsFor } from './nurse-follow-up-form';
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
  await i18n.instance.init({ lng: 'en', resources: { en: { translation: en }, fr: { translation: fr } } });
});

const mockUseConfig = vi.mocked(useConfig);
const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUsePatient = vi.mocked(usePatient);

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

// A synthetic form built like the nurse form: the same kinds of questions and warnings (#976)
const schema = {
  pages: [
    {
      sections: [
        {
          questions: [
            { label: 'Follow-up date and time', type: 'encounterDatetime', questionOptions: { rendering: 'date' } },
            {
              label: 'Time point',
              questionOptions: {
                concept: 'time-point',
                answers: [
                  { concept: 'morning-answer', label: 'Matin' },
                  { concept: 'evening-answer', label: 'Soir' },
                ],
              },
            },
            ...['left', 'right'].map((arm) => ({
              label: `Blood pressure, ${arm} arm (mmHg)`,
              questionOptions: { concept: `bp-${arm}` },
              questions: [
                {
                  label: 'Systolic (mmHg)',
                  questionOptions: { concept: 'systolic' },
                  validators: [
                    {
                      type: 'js_expression',
                      warnsWhenExpression: '!isEmpty(myValue) && (myValue < 90 || myValue >= 140)',
                      message: 'Systolic',
                    },
                  ],
                },
                {
                  label: 'Diastolic (mmHg)',
                  questionOptions: { concept: 'diastolic' },
                  validators: [
                    {
                      type: 'js_expression',
                      warnsWhenExpression: '!isEmpty(myValue) && (myValue < 60 || myValue >= 90)',
                      message: 'Diastolic',
                    },
                  ],
                },
              ],
            })),
            {
              label: 'Respiratory rate (/min)',
              questionOptions: { concept: 'respiratory-rate' },
              validators: [
                {
                  type: 'js_expression',
                  warnsWhenExpression: '!isEmpty(myValue) && age < 12 && (myValue < 18 || myValue > 30)',
                  message: 'RR child',
                },
                {
                  type: 'js_expression',
                  warnsWhenExpression: '!isEmpty(myValue) && !(age < 12) && (myValue < 12 || myValue > 20)',
                  message: 'RR adult',
                },
              ],
            },
            {
              label: 'SpO2 (%)',
              questionOptions: { concept: 'spo2' },
              validators: [
                { type: 'js_expression', warnsWhenExpression: '!isEmpty(myValue) && myValue < 92', message: 'SpO2' },
              ],
            },
            { label: 'Temperature (°C)', questionOptions: { concept: 'temperature' } },
          ],
        },
      ],
    },
  ],
};
const frenchLabels = {
  'Blood pressure, left arm (mmHg)': 'Tension artérielle, bras gauche (mmHg)',
  'Blood pressure, right arm (mmHg)': 'Tension artérielle, bras droit (mmHg)',
  'Respiratory rate (/min)': 'Fréquence respiratoire (/min)',
  'Temperature (°C)': 'Température (°C)',
};
const englishLabels = { Matin: 'Morning', Soir: 'Evening' };

const adult = { birthDate: '1980-05-01', gender: 'female' };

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

describe('the current stay (#988)', () => {
  const inVisit = (enc: NurseFollowUpEncounter, visit: string) => ({ ...enc, visit: { uuid: visit } });

  it("keeps every form of the newest form's visit, however long the gap between them", () => {
    const table = toNurseFollowUpTable(
      [
        inVisit(encounter('day-1', '2026-11-24T21:00:00.000+0000', [obs('spo2', 'SpO2', 97)]), 'this-stay'),
        inVisit(encounter('day-2', '2026-11-25T06:50:00.000+0000', [obs('spo2', 'SpO2', 96)]), 'this-stay'),
        // Five days later, more than gapHours (72 h): still the same visit, so the same stay
        inVisit(encounter('day-7', '2026-11-30T04:30:00.000+0000', [obs('spo2', 'SpO2', 95)]), 'this-stay'),
      ],
      nurseFollowUp,
    );

    expect(table.columns.map((column) => column.uuid)).toEqual(['day-7', 'day-2', 'day-1']);
    expect(table.earlierCount).toBe(0);
  });

  it("counts the forms of another visit as a previous stay, even within gapHours", () => {
    const table = toNurseFollowUpTable(
      [
        inVisit(encounter('before', '2026-11-29T08:00:00.000+0000', [obs('spo2', 'SpO2', 97)]), 'previous-stay'),
        inVisit(encounter('now', '2026-11-30T08:00:00.000+0000', [obs('spo2', 'SpO2', 96)]), 'this-stay'),
      ],
      nurseFollowUp,
    );

    expect(table.columns.map((column) => column.uuid)).toEqual(['now']);
    expect(table.earlierCount).toBe(1);
  });

  it('asks for each encounter\'s visit', () => {
    expect(nurseFollowUpUrl('patient-uuid', 'follow-up-type')).toContain('visit:(uuid)');
  });
});

describe('the highlight style (#988)', () => {
  // Carbon colours every cell grey with these; a highlighted cell must outrank both to show red
  const carbon = ['.cds--data-table td', '.cds--data-table tbody tr:hover td'];
  const specificity = (selector: string) => {
    const ids = (selector.match(/#[\w-]+/g) ?? []).length;
    const classes = (selector.match(/\.[\w-]+|:(?!:)[\w-]+|\[[^\]]+\]/g) ?? []).length;
    const elements = selector
      .replace(/[.#:][\w-]+|\[[^\]]+\]/g, ' ')
      .split(/[\s>+~]+/)
      .filter(Boolean).length;
    return ids * 10000 + classes * 100 + elements;
  };

  it('outranks the Carbon cell colour, at rest and on hover, and keeps a cue besides colour', async () => {
    const { compile } = await import('sass-embedded');
    const css = compile(resolve(__dirname, '../surveillance/surveillance-table.scss'), {
      loadPaths: [resolve(__dirname, '../../node_modules')],
    }).css;
    const rule = css.match(/([^{}]*\.abnormal[^{}]*)\{([^}]*)\}/);
    const selectors = rule[1].split(',').map((selector) => selector.trim());
    const atRest = selectors.find((selector) => !selector.includes(':hover'));
    const onHover = selectors.find((selector) => selector.includes(':hover'));

    expect(specificity(atRest)).toBeGreaterThan(specificity(carbon[0]));
    expect(specificity(onHover)).toBeGreaterThan(specificity(carbon[1]));
    expect(rule[2]).toMatch(/color:\s*var\(--cds-text-error/);
    expect(rule[2]).toMatch(/font-weight:\s*600/);
    expect(rule[2]).not.toContain('!important');
  });
});

describe('with the form (#988)', () => {
  const form = readFormSchema(schema, englishLabels);

  it('labels rows and time points as the form does, both arms alike', () => {
    const table = toNurseFollowUpTable(encounters, nurseFollowUp, form, adult);

    expect(table.rows.map((row) => row.label)).toEqual([
      'Blood pressure, left arm (mmHg)',
      'Blood pressure, right arm (mmHg)',
      'Respiratory rate (/min)',
      'SpO2 (%)',
      'Temperature (°C)',
    ]);
    expect(table.columns.map((column) => column.timePoint)).toEqual(['Evening', 'Morning']);
    expect(
      toNurseFollowUpTable(encounters, nurseFollowUp, readFormSchema(schema, frenchLabels), adult).rows.map(
        (row) => row.label,
      ),
    ).toEqual([
      'Tension artérielle, bras gauche (mmHg)',
      'Tension artérielle, bras droit (mmHg)',
      'Fréquence respiratoire (/min)',
      'SpO2 (%)',
      'Température (°C)',
    ]);
  });

  it('flags the values the form warns about, each arm and member on its own', () => {
    const [evening, morning] = toNurseFollowUpTable(encounters, nurseFollowUp, form, adult).columns;

    expect(morning.warnings).toEqual({
      'bp-left': ['Systolic', 'Diastolic'],
      'bp-right': ['Systolic', 'Diastolic'],
      'respiratory-rate': ['RR adult'],
      spo2: ['SpO2'],
    });
    expect(evening.warnings).toEqual({});
  });

  it("judges the respiratory rate by the patient's age at the reading's time", () => {
    // 22 /min: above the adult limit (20), within the 5-11 years one (30)
    const child = { birthDate: '2016-11-28', gender: 'male' };
    expect(toNurseFollowUpTable(encounters, nurseFollowUp, form, child).columns[1].warnings['respiratory-rate']).toBe(
      undefined,
    );
    // Turned 12 the day after the reading
    const almostTwelve = { birthDate: '2014-11-28', gender: 'male' };
    expect(
      toNurseFollowUpTable(encounters, nurseFollowUp, form, almostTwelve).columns[1].warnings['respiratory-rate'],
    ).toBe(undefined);
    const twelve = { birthDate: '2014-11-27', gender: 'male' };
    expect(
      toNurseFollowUpTable(encounters, nurseFollowUp, form, twelve).columns[1].warnings['respiratory-rate'],
    ).toEqual(['RR adult']);
  });

  it("heads each column with the reading's own time, the form's date-time question, not when it was saved", () => {
    const saved = {
      ...encounter('late', '2026-11-27T09:30:00.000+0000', [obs('spo2', 'SpO2', 97)]),
      dateCreated: '2026-11-27T10:20:00.000+0000',
    };
    const table = toNurseFollowUpTable([saved], nurseFollowUp, form, adult);
    expect(table.columns[0].time.toISOString()).toBe('2026-11-27T09:30:00.000Z');
  });
});

describe("the nurse form's own warnings", () => {
  // The form file itself: the table must evaluate its expressions as the form does
  const nurseForm = JSON.parse(
    readFileSync(
      resolve(
        __dirname,
        '../../../../../sites/mugamba/configs/openmrs/initializer_config/ampathforms/UVL-IPD-Follow-up-Nurse-Form.json',
      ),
      'utf8',
    ),
  );
  const form = readFormSchema(nurseForm);
  const rowConcepts = Object.fromEntries(
    nurseForm.pages
      .flatMap((page) => page.sections)
      .flatMap((section) => section.questions)
      .filter((question) => question.questionOptions?.concept)
      .map((question) => [question.id, question]),
  );
  const member = (group: string, index: number) =>
    questionKey(
      rowConcepts[group].questions[index].questionOptions.concept,
      rowConcepts[group].questionOptions.concept,
    );
  const flagged = (key: string, value: number, age = 40) => warningsFor(value, form.warnings[key], { age }).length > 0;

  it('are read for both arms, the respiratory rate and SpO2, and work in the evaluator', () => {
    for (const arm of ['bpLeftArm', 'bpRightArm']) {
      expect([89, 90, 139, 140].map((value) => flagged(member(arm, 0), value))).toEqual([true, false, false, true]);
      expect([59, 60, 89, 90].map((value) => flagged(member(arm, 1), value))).toEqual([true, false, false, true]);
    }
    const spo2 = rowConcepts.oxygenSaturation.questionOptions.concept;
    expect([97, 98].map((value) => flagged(spo2, value))).toEqual([true, false]);
    const rr = rowConcepts.respiratoryRate.questionOptions.concept;
    expect([15, 16, 20, 21].map((value) => flagged(rr, value))).toEqual([true, false, false, true]);
    expect([29, 30, 60, 61].map((value) => flagged(rr, value, 0))).toEqual([true, false, false, true]);
    expect(flagged(rowConcepts.temperature.questionOptions.concept, 41)).toBe(false);
  });

  it('state the same limits as the hint under the field (#996)', () => {
    const numbers = (text: string): Array<string> => text.match(/\d+/g) ?? [];
    const withHint = nurseForm.pages
      .flatMap((page) => page.sections)
      .flatMap((section) => section.questions)
      .filter((question) => question.questionInfo);
    expect(withHint.map((question) => question.id)).toEqual(['respiratoryRate', 'oxygenSaturation']);
    for (const question of withHint) {
      const messages = form.warnings[question.questionOptions.concept].map((warning) => warning.message);
      // Every number of the hint is stated by one of the warnings (English part of the message)
      expect(
        messages.some((message) => {
          const limits = numbers(message.split(' / ')[1]);
          return numbers(question.questionInfo).every((limit) => limits.includes(limit));
        }),
      ).toBe(true);
    }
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
    // The key the patient chart revalidates after a save: /encounter and patient=<uuid>
    expect(url).toContain('/encounter?patient=patient-uuid&');
    expect(url).toContain('form:(uuid)');
    expect(url).toContain('groupMembers:(uuid,concept:(uuid,display),value,formFieldPath)');
    expect(nurseFollowUpUrl('patient-uuid', '')).toBeNull();
  });
});

describe('NurseFollowUpTable', () => {
  let served: Array<NurseFollowUpEncounter>;
  const formResources = [
    { name: 'JSON schema', valueReference: 'schema-clob' },
    { name: 'Nurse form_translations_en', valueReference: 'en-clob' },
    { name: 'Nurse form_translations_fr', valueReference: 'fr-clob' },
  ];

  beforeEach(() => {
    served = encounters;
    mockUsePatient.mockReturnValue({ patient: adult, isLoading: false, error: null } as any);
    mockOpenmrsFetch.mockImplementation(((url: string) => {
      const reply = (data: unknown) => Promise.resolve({ data } as any);
      if (url.includes('/encounter?')) {
        return reply({ results: served });
      }
      if (url.includes('/form/nurse-form?v=full')) {
        return reply({ uuid: 'nurse-form', resources: formResources });
      }
      if (url.endsWith('/clobdata/schema-clob')) {
        // The clob comes back as text or as parsed JSON, depending on the server
        return reply(JSON.stringify(schema));
      }
      if (url.endsWith('/clobdata/en-clob')) {
        return reply({ translations: englishLabels });
      }
      if (url.endsWith('/clobdata/fr-clob')) {
        return reply({ translations: frenchLabels });
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    }) as any);
  });

  const withConfig = (config: Partial<NurseFollowUpConfig> = {}) =>
    mockUseConfig.mockReturnValue({ nurseFollowUp: { ...nurseFollowUp, ...config } });

  // A cache of its own per test; the refresh test uses the shared one, as the patient chart does
  const renderTable = (patientUuid = 'patient-uuid') =>
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <NurseFollowUpTable patientUuid={patientUuid} />
      </SWRConfig>,
    );

  const cells = () =>
    screen
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .queryAllByRole('cell')
          .map((cell) => cell.textContent),
      );

  it('renders nothing for a patient without a nurse follow-up form', async () => {
    served = [encounters[2]];
    withConfig();
    const { container } = renderTable();
    await waitFor(() => expect(mockOpenmrsFetch).toHaveBeenCalledWith(expect.stringContaining('/encounter?')));
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing without an encounter type configured', () => {
    withConfig({ encounterTypeUuid: '' });
    const { container } = renderTable();
    expect(container).toBeEmptyDOMElement();
  });

  it('shows one column per form, newest first, and one row per reading, labelled as the form labels them', async () => {
    withConfig();
    renderTable();

    expect(await screen.findByText('Inpatient follow-up (nurse)')).toBeInTheDocument();
    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Time point', 'Evening27/11 18:00', 'Morning27/11 07:00']);
    expect(cells()).toEqual([
      ['Blood pressure, left arm (mmHg)', '130 / 85', '150 / 95'],
      ['Blood pressure, right arm (mmHg)', '-- / 80', '145 / 90'],
      ['Respiratory rate (/min)', '--', '22'],
      ['SpO2 (%)', '--', '91'],
      ['Temperature (°C)', '37.8', '--'],
    ]);
  });

  it("highlights the values outside the form's warning limits, with the form's messages", async () => {
    withConfig();
    renderTable();

    expect(await screen.findByText(en.nurseFollowUpWarningsNote)).toBeInTheDocument();
    const spo2 = screen.getAllByRole('row').find((row) => row.textContent?.startsWith('SpO2'));
    const [, evening, morning] = within(spo2).getAllByRole('cell');
    expect(morning).toHaveAttribute('title', 'SpO2');
    expect(evening).not.toHaveAttribute('title');
    const leftArm = screen.getAllByRole('row').find((row) => row.textContent?.startsWith('Blood pressure, left'));
    expect(within(leftArm).getAllByRole('cell')[2]).toHaveAttribute('title', 'Systolic\nDiastolic');
  });

  it('still shows the readings, with the concept names and no highlight, when the form cannot be read', async () => {
    withConfig({ formUuids: [] });
    renderTable();

    expect(await screen.findByText('Inpatient follow-up (nurse)')).toBeInTheDocument();
    // Without formUuids every form of the type is shown, the doctor's (12:00) too
    expect(cells()[0]).toEqual(['BP left arm', '130 / 85', '--', '150 / 95']);
    expect(screen.queryByText(en.nurseFollowUpWarningsNote)).not.toBeInTheDocument();
    expect(screen.getAllByRole('cell').some((cell) => cell.hasAttribute('title'))).toBe(false);
  });

  it('shows a reading saved from the patient chart without a reload', async () => {
    withConfig();
    // The shared cache, as the patient chart's: a patient of its own so other tests do not touch it
    render(<NurseFollowUpTable patientUuid="refresh-patient" />);
    expect(await screen.findAllByRole('columnheader')).toHaveLength(3);

    served = [
      ...encounters,
      encounter('midday', '2026-11-27T12:00:00.000+0000', [
        obs('time-point', 'Time point', { uuid: 'morning-answer', display: 'Matin' }),
        obs('spo2', 'SpO2', 98),
      ]),
    ];
    // What the patient chart's form entry does after a save: invalidatePatientEncounters()
    await act(() =>
      mutate((key) => typeof key === 'string' && key.includes('/encounter') && key.includes('patient=refresh-patient')),
    );

    await waitFor(() => expect(screen.getAllByRole('columnheader')).toHaveLength(4));
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toContain('Morning27/11 12:00');
  });

  describe('in a French session', () => {
    beforeAll(async () => {
      await i18n.instance.changeLanguage('fr');
    });
    afterEach(async () => {
      await i18n.instance.changeLanguage('en');
    });

    it("writes decimals with a comma and labels rows with the form's French labels", async () => {
      withConfig();
      renderTable();

      await screen.findByText("Suivi d'hospitalisation (infirmier)");
      expect(cells()[0][0]).toBe('Tension artérielle, bras gauche (mmHg)');
      expect(cells()[1][0]).toBe('Tension artérielle, bras droit (mmHg)');
      expect(cells()[4]).toEqual(['Température (°C)', '37,8', '--']);
      expect(screen.getByText(fr.nurseFollowUpWarningsNote)).toBeInTheDocument();
    });
  });
});
