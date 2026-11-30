import { Type } from '@openmrs/esm-framework';
import type { CodeMapping } from './partograph/partograph-math';

const concept = (description: string) => ({ _type: Type.ConceptUuid, _default: '', _description: description });

const codeMapping = (description: string) => ({
  _type: Type.Array,
  _default: [],
  _description: description,
  _elements: {
    concept: { _type: Type.ConceptUuid, _description: 'Answer concept saved by the form' },
    code: { _type: Type.String, _description: 'Code drawn on the partograph' },
  },
});

/**
 * The configuration lives under this name in the site config, not under the module name.
 *
 * Core 11 computes an extension's configuration as soon as its slot renders it, but only loads
 * the module, and so runs `startupApp()` and `defineConfigSchema`, once the component itself is
 * fetched. Keys under the module name were therefore first checked against the bare implicit
 * schema ("Display conditions", "Translation overrides"), and each logged "Unknown config key …
 * Ignoring." before the real schema arrived (UAT, #498). No extension belongs to this name, so
 * its values are only checked once `startupApp()` has defined the schema.
 */
export const configNamespace = '@madiro/uvl-partograph';

/**
 * Every UUID comes from the site configuration (the Partograph Reading form's concepts); the
 * module ships none. With no encounter type configured the chart renders nothing.
 */
export const configSchema = {
  anaesthesia: {
    encounterTypeUuid: {
      _type: Type.UUID,
      _default: '',
      _description: 'Encounter type of the anaesthesia monitoring readings. Without it the chart renders nothing.',
    },
    readingGroupConcept: concept('Obs group holding one reading (the group of the Anaesthesia Monitoring forms)'),
    readingTimeConcept: concept('Time of a reading inside a group. Old 12-reading records carry it; one-reading records use the encounter time'),
    concepts: {
      systolicBp: concept('Systolic blood pressure (mmHg)'),
      diastolicBp: concept('Diastolic blood pressure (mmHg)'),
      pulse: concept('Pulse (/min)'),
      respiration: concept('Respiration (/min)'),
      spo2: concept('SpO2 (%)'),
      stage: concept('Stage of the operation (coded)'),
      medication: concept('Medication (text)'),
    },
    readingFormUuid: {
      _type: Type.UUID,
      _default: '',
      _description:
        'Form opened by the "Anaesthesia" button of the patient chart\'s side panel. Without it the button is not shown.',
    },
    readingsPerForm: {
      _type: Type.Number,
      _default: 1,
      _description:
        'Readings that one encounter of readingFormUuid holds. 1: each click opens a new encounter. More: the button reopens that form\'s encounter of the current operation while it has a free reading, and opens a new one after',
    },
    gapHours: {
      _type: Type.Number,
      _default: 12,
      _description:
        'Only the latest operation is charted: readings before a gap longer than this many hours belong to an earlier operation',
    },
    minimumHours: {
      _type: Type.Number,
      _default: 2,
      _description: 'Shortest time axis, in hours from the first reading',
    },
  },
  encounterTypeUuid: {
    _type: Type.UUID,
    _default: '',
    _description: 'Encounter type of the partograph readings',
  },
  labourGapHours: {
    _type: Type.Number,
    _default: 24,
    _description:
      'Only the current labour is charted: readings before a gap longer than this many hours belong to an earlier labour',
  },
  minimumHours: {
    _type: Type.Number,
    _default: 12,
    _description: 'Shortest time axis, in hours from the first reading',
  },
  showWhenEmpty: {
    _type: Type.Boolean,
    _default: false,
    _description: 'Show the card with a "no readings" message for a patient without readings, instead of hiding it',
  },
  concepts: {
    fetalHeartRate: concept('Fetal heart rate (bpm)'),
    cervicalDilatation: concept('Cervical dilatation (cm)'),
    headDescent: concept('Descent of the head (fifths palpable)'),
    contractionsPer10Min: concept('Contractions per 10 minutes'),
    contractionDuration: concept('Duration of contractions (seconds)'),
    oxytocinConcentration: concept('Oxytocin (U/L)'),
    oxytocinDrops: concept('Oxytocin drip (drops/min)'),
    pulse: concept('Maternal pulse (/min)'),
    systolicBp: concept('Systolic blood pressure (mmHg)'),
    diastolicBp: concept('Diastolic blood pressure (mmHg)'),
    temperature: concept('Temperature (°C)'),
    amnioticFluid: concept('Amniotic fluid (coded)'),
    headMoulding: concept('Head moulding (coded)'),
    medicationsGiven: concept('Medications given (text)'),
    urineProtein: concept('Urine protein, dipstick (coded). Without it, with the next two, the Urine row is hidden'),
    urineAcetone: concept('Urine acetone (ketones), dipstick (coded)'),
    urineVolume: concept('Urine volume (ml)'),
  },
  liquorCodes: codeMapping('Amniotic fluid answers and their partograph codes (I, C, M, B)'),
  mouldingCodes: codeMapping('Head moulding answers and their partograph codes (0, +, ++, +++)'),
  urineCodes: codeMapping('Urine protein and acetone dipstick answers and the codes written in the Urine row'),
  readingFormUuid: {
    _type: Type.UUID,
    _default: '',
    _description:
      'Form opened by the "Partograph" button of the patient chart\'s side panel. Without it the button is not shown.',
  },
  nurseFollowUp: {
    encounterTypeUuid: {
      _type: Type.UUID,
      _default: '',
      _description: 'Encounter type of the inpatient follow-up by the nurse. Without it the table renders nothing.',
    },
    formUuids: {
      _type: Type.Array,
      _default: [],
      _elements: { _type: Type.UUID },
      _description:
        'Forms whose encounters are shown (the encounter type is shared with the doctor\'s follow-up). Empty: every form of the encounter type. The rows are labelled as these forms label them, and a value outside the limits of their warnings is highlighted.',
    },
    timePointConcept: concept('Time point of the reading (Matin, Midi, Soir), shown in the column heading'),
    rowConcepts: {
      _type: Type.Array,
      _default: [],
      _elements: { _type: Type.ConceptUuid },
      _description:
        'One row each, in this order: a top-level value, or an obs group (blood pressure of one arm) whose members are written "120 / 80". Empty: every top-level obs.',
    },
    memberConcepts: {
      _type: Type.Array,
      _default: [],
      _elements: { _type: Type.ConceptUuid },
      _description: 'Order of the members of a group row (systolic, then diastolic). Empty: the order the server returns.',
    },
    gapHours: {
      _type: Type.Number,
      _default: 72,
      _description:
        "Only the current stay is shown: the newest form's visit. Used only for forms without a visit: readings before a gap longer than this many hours are left out",
    },
  },
  surveillance: {
    encounterTypeUuid: {
      _type: Type.UUID,
      _default: '',
      _description: 'Encounter type of the 24-Hour Surveillance form. Without it the table renders nothing.',
    },
    timePointConcept: concept('Time point of the reading (30 min … 24 h), shown as the column heading'),
    newbornGroupConcept: concept('Obs group holding the values of one newborn'),
    motherConcepts: {
      _type: Type.Array,
      _default: [],
      _elements: { _type: Type.ConceptUuid },
      _description: "Mother's values (top-level obs), one row each, in this order. Empty: every top-level value.",
    },
    newbornConcepts: {
      _type: Type.Array,
      _default: [],
      _elements: { _type: Type.ConceptUuid },
      _description: "Each newborn's values (members of the newborn group), one row each, in this order. Empty: every member.",
    },
    gapHours: {
      _type: Type.Number,
      _default: 48,
      _description: 'Only the current delivery is shown: readings before a gap longer than this many hours are left out',
    },
  },
};

export interface SurveillanceConfig {
  encounterTypeUuid: string;
  timePointConcept: string;
  newbornGroupConcept: string;
  motherConcepts: Array<string>;
  newbornConcepts: Array<string>;
  gapHours: number;
}

export interface NurseFollowUpConfig {
  encounterTypeUuid: string;
  formUuids: Array<string>;
  timePointConcept: string;
  rowConcepts: Array<string>;
  memberConcepts: Array<string>;
  gapHours: number;
}

export type PartographConcepts = { [K in keyof (typeof configSchema)['concepts']]: string };

export interface PartographConfig {
  anaesthesia?: AnaesthesiaConfig;
  encounterTypeUuid: string;
  labourGapHours: number;
  minimumHours: number;
  showWhenEmpty: boolean;
  concepts: PartographConcepts;
  liquorCodes: Array<CodeMapping>;
  mouldingCodes: Array<CodeMapping>;
  urineCodes: Array<CodeMapping>;
  readingFormUuid: string;
  surveillance: SurveillanceConfig;
  nurseFollowUp?: NurseFollowUpConfig;
}

export type AnaesthesiaConcepts = { [K in keyof (typeof configSchema)['anaesthesia']['concepts']]: string };

export interface AnaesthesiaConfig {
  encounterTypeUuid: string;
  readingGroupConcept: string;
  readingTimeConcept: string;
  concepts: AnaesthesiaConcepts;
  readingFormUuid: string;
  readingsPerForm: number;
  gapHours: number;
  minimumHours: number;
}
