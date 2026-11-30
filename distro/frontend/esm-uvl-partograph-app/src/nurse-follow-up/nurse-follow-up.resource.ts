import { parseDate, restBaseUrl, useOpenmrsFetchAll } from '@openmrs/esm-framework';
import { useMemo } from 'react';
import type { NurseFollowUpConfig } from '../config-schema';
import { currentLabour } from '../partograph/partograph-math';
import { displayValue, type SurveillanceObs } from '../surveillance/surveillance.resource';

export interface NurseFollowUpEncounter {
  uuid: string;
  encounterDatetime: string;
  encounterType?: { uuid: string };
  form?: { uuid: string } | null;
  /** Top-level obs only: the members of a group come under the group's `groupMembers`. */
  obs: Array<SurveillanceObs>;
}

/** One saved nurse follow-up form: one column of the table. */
export interface NurseFollowUpColumn {
  uuid: string;
  time: Date;
  /** The time point answer (Matin, Midi, Soir), as the user's locale names it. */
  timePoint?: string;
  /**
   * The text of each row, by row concept. A value is the obs's own; a group (blood pressure of one
   * arm) is its members joined by " / " in the order of `memberConcepts` ("120 / 80").
   */
  values: Record<string, string>;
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
const representation = `custom:(uuid,encounterDatetime,encounterType:(uuid),form:(uuid),obs:(${obsRepresentation},groupMembers:(${obsRepresentation})))`;

export function nurseFollowUpUrl(patientUuid: string, encounterTypeUuid: string): string | null {
  if (!patientUuid || !encounterTypeUuid) {
    return null;
  }
  return `${restBaseUrl}/encounter?patient=${patientUuid}&encounterType=${encounterTypeUuid}&v=${representation}&limit=100`;
}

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
 * Turns the saved nurse follow-up encounters into a table: one column per encounter, newest first,
 * headed by its time point and time; one row per configured concept. A row is either a top-level
 * value (respiratory rate, SpO2, temperature) or an obs group (blood pressure of one arm), so the
 * two arms, which share the systolic and diastolic concepts, each keep their own row.
 *
 * Encounters of another type or of another form of the same type (the doctor's follow-up) are left
 * out, since OpenMRS ignores a search filter it does not support. Only the current stay is kept:
 * readings before a gap longer than `gapHours`.
 */
export function toNurseFollowUpTable(
  encounters: Array<NurseFollowUpEncounter>,
  config: NurseFollowUpConfig,
): NurseFollowUpTableData {
  const labels = new Map<string, string>();
  const remember = (obs: SurveillanceObs) => {
    if (obs.concept?.uuid && !labels.has(obs.concept.uuid)) {
      labels.set(obs.concept.uuid, obs.concept.display ?? obs.concept.uuid);
    }
  };
  const wanted = (concept: string) => !config.rowConcepts.length || config.rowConcepts.includes(concept);

  const all = encounters
    .filter((encounter) => !encounter.encounterType || encounter.encounterType.uuid === config.encounterTypeUuid)
    .filter((encounter) => !config.formUuids.length || config.formUuids.includes(encounter.form?.uuid ?? ''))
    .map((encounter): NurseFollowUpColumn => {
      const column: NurseFollowUpColumn = {
        uuid: encounter.uuid,
        time: parseDate(encounter.encounterDatetime),
        values: {},
      };
      for (const obs of encounter.obs ?? []) {
        const concept = obs.concept?.uuid;
        if (!concept) {
          continue;
        }
        if (concept === config.timePointConcept) {
          column.timePoint = displayValue(obs.value);
          continue;
        }
        if (!wanted(concept)) {
          continue;
        }
        const text = obs.groupMembers?.length ? groupText(obs, config.memberConcepts) : displayValue(obs.value);
        if (text !== undefined && column.values[concept] === undefined) {
          column.values[concept] = text;
          remember(obs);
        }
      }
      return column;
    })
    .filter((column) => Object.keys(column.values).length > 0);

  const { readings, earlierCount } = currentLabour(all, config.gapHours);
  const columns = [...readings].reverse();
  const order = config.rowConcepts.length ? config.rowConcepts : [...labels.keys()];
  const rows = order
    .filter((concept) => columns.some((column) => column.values[concept] !== undefined))
    .map((concept) => ({ concept, label: labels.get(concept) ?? concept }));

  return { columns, rows, earlierCount };
}

export function useNurseFollowUp(patientUuid: string, config: NurseFollowUpConfig) {
  const { data, error, isLoading } = useOpenmrsFetchAll<NurseFollowUpEncounter>(
    nurseFollowUpUrl(patientUuid, config?.encounterTypeUuid),
  );
  const table = useMemo(() => (data && config ? toNurseFollowUpTable(data, config) : undefined), [data, config]);
  return { table, error, isLoading };
}
