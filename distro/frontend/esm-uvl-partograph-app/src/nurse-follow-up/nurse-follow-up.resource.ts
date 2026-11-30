import { parseDate, restBaseUrl } from '@openmrs/esm-framework';
import dayjs from 'dayjs';
import { useMemo } from 'react';
import useSWR from 'swr';
import type { NurseFollowUpConfig } from '../config-schema';
import { currentLabour } from '../partograph/partograph-math';
import { displayValue, fetchEveryPage, type SurveillanceObs } from '../surveillance/surveillance.resource';
import { type NurseFollowUpForm, questionKey, warningsFor } from './nurse-follow-up-form';

export interface NurseFollowUpEncounter {
  uuid: string;
  encounterDatetime: string;
  encounterType?: { uuid: string };
  form?: { uuid: string } | null;
  visit?: { uuid: string } | null;
  /** Top-level obs only: the members of a group come under the group's `groupMembers`. */
  obs: Array<SurveillanceObs>;
}

/** One saved nurse follow-up form: one column of the table. */
export interface NurseFollowUpColumn {
  uuid: string;
  /**
   * The reading's time: the encounter's date and time, which the form's own « Date et heure du suivi »
   * question sets (an `encounterDatetime` question; the form has no other time).
   */
  time: Date;
  /** The time point answer (Matin, Midi, Soir), as the user's locale names it. */
  timePoint?: string;
  /**
   * The text of each row, by row concept. A value is the obs's own; a group (blood pressure of one
   * arm) is its members joined by " / " in the order of `memberConcepts` ("120 / 80").
   */
  values: Record<string, string>;
  /** The encounter's visit: the stay the reading belongs to. */
  visit?: string;
  /**
   * By row concept, the messages of the form's warnings its value sets off (#976): the cell is
   * highlighted. A group row collects those of its members.
   */
  warnings: Record<string, Array<string>>;
}

/** Who the readings are of, for the form's warning expressions. */
export interface NurseFollowUpPatient {
  /** FHIR `birthDate` */
  birthDate?: string;
  /** FHIR `gender` */
  gender?: string;
}

export interface NurseFollowUpRow {
  concept: string;
  label: string;
}

export interface NurseFollowUpTableData {
  /** Newest first. */
  columns: Array<NurseFollowUpColumn>;
  rows: Array<NurseFollowUpRow>;
  earlierCount: number;
}

const obsRepresentation = 'uuid,concept:(uuid,display),value,formFieldPath';
const representation = `custom:(uuid,encounterDatetime,encounterType:(uuid),form:(uuid),visit:(uuid),obs:(${obsRepresentation},groupMembers:(${obsRepresentation})))`;
const pageSize = 100;

/**
 * A plain string with `/encounter` and `patient=<uuid>`: the SWR key the patient chart revalidates
 * after a form is saved, so a saved reading shows without a reload (#988, see `fetchEveryPage`).
 */
export function nurseFollowUpUrl(patientUuid: string, encounterTypeUuid: string): string | null {
  if (!patientUuid || !encounterTypeUuid) {
    return null;
  }
  return `${restBaseUrl}/encounter?patient=${patientUuid}&encounterType=${encounterTypeUuid}&v=${representation}&limit=${pageSize}`;
}

/**
 * The current stay: the forms of the newest form's visit (#988). A time gap is used only when the
 * newest form has no visit: the gap alone hid forms of the same, still open, visit once a few days
 * passed without a reading.
 */
function currentStay(all: Array<NurseFollowUpColumn>, gapHours: number) {
  const newest = all.reduce<NurseFollowUpColumn | undefined>(
    (latest, column) => (!latest || column.time.getTime() > latest.time.getTime() ? column : latest),
    undefined,
  );
  if (!newest?.visit) {
    return currentLabour(all, gapHours);
  }
  const readings = all
    .filter((column) => column.visit === newest.visit)
    .sort((a, b) => a.time.getTime() - b.time.getTime());
  return { readings, earlierCount: all.length - readings.length };
}

/** Group members in the configured order (systolic, then diastolic), as `groupText` writes them. */
function inOrder(members: Array<SurveillanceObs>, memberConcepts: Array<string>): Array<SurveillanceObs> {
  const rank = (member: SurveillanceObs) => {
    const index = memberConcepts.indexOf(member.concept?.uuid);
    return index < 0 ? memberConcepts.length : index;
  };
  return [...members].sort((a, b) => rank(a) - rank(b));
}

const sexes: Record<string, string> = { female: 'F', male: 'M', other: 'O', unknown: 'U' };

function groupText(group: SurveillanceObs, memberConcepts: Array<string>): string | undefined {
  const members = (group.groupMembers ?? [])
    .map((member) => ({ concept: member.concept?.uuid, text: displayValue(member.value) }))
    .filter((member) => member.concept && member.text !== undefined);
  if (!members.length) {
    return undefined;
  }
  if (!memberConcepts.length) {
    return members.map((member) => member.text).join(' / ');
  }
  const byConcept = new Map(members.map((member) => [member.concept, member.text]));
  // A configured member missing from this reading keeps its place: "-- / 80" still reads as the diastolic
  const ordered = memberConcepts.map((concept) => byConcept.get(concept) ?? '--');
  while (ordered.length && ordered[ordered.length - 1] === '--') {
    ordered.pop();
  }
  const others = members.filter((member) => !memberConcepts.includes(member.concept)).map((member) => member.text);
  return [...ordered, ...others].join(' / ');
}

/**
 * No form of the configured ones, but encounters of other forms that hold configured readings: then
 * `formUuids` most likely names the wrong form and the card silently shows nothing (#977 on UAT: the
 * uuid written inside the form JSON is not the one Initializer saves the form under, which it derives
 * from the form's name and version). Checked only when nothing is shown, so a correctly configured
 * card never warns.
 */
function warnAboutOtherForms(leftOut: Array<NurseFollowUpEncounter>, config: NurseFollowUpConfig) {
  if (!config.rowConcepts.length) {
    return;
  }
  const forms = new Set(
    leftOut
      .filter((encounter) => (encounter.obs ?? []).some((obs) => config.rowConcepts.includes(obs.concept?.uuid)))
      .map((encounter) => encounter.form?.uuid ?? 'none'),
  );
  if (forms.size) {
    console.warn(
      `uvl-ipd-nurse-follow-up-widget: encounters of form(s) ${[...forms].join(', ')} hold configured readings ` +
        `but are not in nurseFollowUp.formUuids (${config.formUuids.join(', ')}), so they are not shown`,
    );
  }
}

/**
 * Turns the saved nurse follow-up encounters into a table: one column per encounter, newest first,
 * headed by its time point and time; one row per configured concept. A row is either a top-level
 * value (respiratory rate, SpO2, temperature) or an obs group (blood pressure of one arm), so the
 * two arms, which share the systolic and diastolic concepts, each keep their own row.
 *
 * With the `form` (#988), rows and time points are labelled as the form labels them, in the
 * session's language (the concepts' own names differ from one arm to the other), and each value is
 * checked against the form's warnings, with the patient's age at the reading's time.
 *
 * Encounters of another type or of another form of the same type (the doctor's follow-up) are left
 * out, since OpenMRS ignores a search filter it does not support. Only the current stay is kept: the
 * newest form's visit (without a visit, readings before a gap longer than `gapHours` are left out).
 */
export function toNurseFollowUpTable(
  encounters: Array<NurseFollowUpEncounter>,
  config: NurseFollowUpConfig,
  form?: NurseFollowUpForm,
  patient?: NurseFollowUpPatient,
): NurseFollowUpTableData {
  const labels = new Map<string, string>();
  const remember = (obs: SurveillanceObs) => {
    if (obs.concept?.uuid && !labels.has(obs.concept.uuid)) {
      labels.set(obs.concept.uuid, obs.concept.display ?? obs.concept.uuid);
    }
  };
  const wanted = (concept: string) => !config.rowConcepts.length || config.rowConcepts.includes(concept);
  const sex = patient?.gender ? (sexes[patient.gender] ?? 'U') : undefined;
  const ageAt = (time: Date) =>
    patient?.birthDate && time ? dayjs(time).diff(dayjs(patient.birthDate), 'year') : undefined;

  const ofType = encounters.filter(
    (encounter) => !encounter.encounterType || encounter.encounterType.uuid === config.encounterTypeUuid,
  );
  const ofForm = (encounter: NurseFollowUpEncounter) =>
    !config.formUuids.length || config.formUuids.includes(encounter.form?.uuid ?? '');
  const all = ofType
    .filter(ofForm)
    .map((encounter): NurseFollowUpColumn => {
      const column: NurseFollowUpColumn = {
        uuid: encounter.uuid,
        time: parseDate(encounter.encounterDatetime),
        values: {},
        visit: encounter.visit?.uuid,
        warnings: {},
      };
      const reader = { age: ageAt(column.time), sex };
      for (const obs of encounter.obs ?? []) {
        const concept = obs.concept?.uuid;
        if (!concept) {
          continue;
        }
        if (concept === config.timePointConcept) {
          const answer = (obs.value as { uuid?: string } | null)?.uuid;
          column.timePoint = (answer && form?.answers[answer]) ?? displayValue(obs.value);
          continue;
        }
        if (!wanted(concept)) {
          continue;
        }
        const text = obs.groupMembers?.length ? groupText(obs, config.memberConcepts) : displayValue(obs.value);
        if (text !== undefined && column.values[concept] === undefined) {
          column.values[concept] = text;
          remember(obs);
          const warnings = obs.groupMembers?.length
            ? inOrder(obs.groupMembers, config.memberConcepts).flatMap((member) =>
                warningsFor(member.value, form?.warnings[questionKey(member.concept?.uuid, concept)], reader),
              )
            : warningsFor(obs.value, form?.warnings[concept], reader);
          if (warnings.length) {
            column.warnings[concept] = warnings;
          }
        }
      }
      return column;
    })
    .filter((column) => Object.keys(column.values).length > 0);
  if (!all.length) {
    warnAboutOtherForms(
      ofType.filter((encounter) => !ofForm(encounter)),
      config,
    );
  }

  const { readings, earlierCount } = currentStay(all, config.gapHours);
  const columns = [...readings].reverse();
  const order = config.rowConcepts.length ? config.rowConcepts : [...labels.keys()];
  const rows = order
    .filter((concept) => columns.some((column) => column.values[concept] !== undefined))
    .map((concept) => ({ concept, label: form?.labels[concept] ?? labels.get(concept) ?? concept }));

  return { columns, rows, earlierCount };
}

export function useNurseFollowUp(
  patientUuid: string,
  config: NurseFollowUpConfig,
  form?: NurseFollowUpForm,
  patient?: NurseFollowUpPatient,
) {
  const { data, error, isLoading } = useSWR(
    nurseFollowUpUrl(patientUuid, config?.encounterTypeUuid),
    fetchEveryPage<NurseFollowUpEncounter>,
  );
  const table = useMemo(
    () => (data && config ? toNurseFollowUpTable(data, config, form, patient) : undefined),
    [data, config, form, patient],
  );
  return { table, error, isLoading };
}
