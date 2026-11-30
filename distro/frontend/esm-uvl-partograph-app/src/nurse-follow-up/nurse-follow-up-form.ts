import { evaluateAsBoolean, openmrsFetch, restBaseUrl } from '@openmrs/esm-framework';
import useSWRImmutable from 'swr/immutable';

/** A non-blocking warning of the form: `warnsWhenExpression` is true for a value outside the limits. */
export interface FormWarning {
  expression: string;
  message: string;
}

/**
 * What the table takes from the form itself (#988), so that it reads as the form does and highlights
 * a value with the same limits as the form's warnings (#976), with nothing written twice.
 *
 * A question is keyed by its concept, or `group>member` for a question inside an obs group (each
 * arm's systolic and diastolic share their concepts).
 */
export interface NurseFollowUpForm {
  /** Question labels, in the session's language. */
  labels: Record<string, string>;
  /** Labels of coded answers by answer concept (Matin, Midi, Soir), in the session's language. */
  answers: Record<string, string>;
  warnings: Record<string, Array<FormWarning>>;
}

interface FormQuestion {
  label?: string;
  questionOptions?: { concept?: string; answers?: Array<{ concept?: string; label?: string }> };
  questions?: Array<FormQuestion>;
  validators?: Array<{ warnsWhenExpression?: string; message?: string }>;
}

interface FormSchema {
  pages?: Array<{ sections?: Array<{ questions?: Array<FormQuestion> }> }>;
}

export function questionKey(concept: string, group?: string): string {
  return group ? `${group}>${concept}` : concept;
}

/** Reads labels, answer labels and warnings out of an O3 form schema; `translations` is the form's own. */
export function readFormSchema(schema: FormSchema, translations: Record<string, string> = {}): NurseFollowUpForm {
  const form: NurseFollowUpForm = { labels: {}, answers: {}, warnings: {} };
  const translate = (label: string) => translations[label] ?? label;
  const visit = (questions: Array<FormQuestion> = [], group?: string) => {
    for (const question of questions) {
      const concept = question.questionOptions?.concept;
      if (concept) {
        const key = questionKey(concept, group);
        if (question.label && form.labels[key] === undefined) {
          form.labels[key] = translate(question.label);
        }
        const warnings = (question.validators ?? [])
          .filter((validator) => validator.warnsWhenExpression)
          .map((validator) => ({ expression: validator.warnsWhenExpression, message: validator.message ?? '' }));
        if (warnings.length && !form.warnings[key]) {
          form.warnings[key] = warnings;
        }
        for (const answer of question.questionOptions?.answers ?? []) {
          if (answer.concept && answer.label && form.answers[answer.concept] === undefined) {
            form.answers[answer.concept] = translate(answer.label);
          }
        }
      }
      visit(question.questions, concept ?? group);
    }
  };
  for (const page of schema?.pages ?? []) {
    for (const section of page.sections ?? []) {
      visit(section.questions);
    }
  }
  return form;
}

/** The form engine's own `isEmpty`: the form's expressions call it. */
function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    (typeof value === 'number' && Number.isNaN(value)) ||
    (Array.isArray(value) && value.length === 0)
  );
}

/**
 * The messages of the form's warnings a value sets off, as the form would show them on entry. The
 * expressions see `myValue`, `age` (whole years, here at the reading's time) and `sex` (M, F, O, U),
 * as in the form engine; an expression that cannot be evaluated here sets nothing off.
 */
export function warningsFor(
  value: unknown,
  warnings: Array<FormWarning> | undefined,
  patient: { age?: number; sex?: string } = {},
) {
  if (!warnings?.length) {
    return [];
  }
  // A numeric obs value comes as a number; anything else is left as it is
  const myValue = (
    typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value)) ? Number(value) : value
  ) as string | number | object;
  return warnings
    .filter((warning) => {
      try {
        return evaluateAsBoolean(warning.expression, { myValue, age: patient.age, sex: patient.sex, isEmpty });
      } catch {
        return false;
      }
    })
    .map((warning) => warning.message);
}

interface FormResource {
  name: string;
  valueReference: string;
}

async function fetchClob(resource: FormResource | undefined) {
  if (!resource) {
    return undefined;
  }
  const { data } = await openmrsFetch(`${restBaseUrl}/clobdata/${resource.valueReference}`);
  return typeof data === 'string' ? JSON.parse(data) : data;
}

/**
 * The schema and the translations Initializer saved with the form (`JSON schema`,
 * `<form name>_translations_<language>`), read as the form engine reads them (`form?v=full`, then
 * `clobdata`).
 */
async function fetchForm(formUuid: string, language: string): Promise<NurseFollowUpForm | undefined> {
  const { data } = await openmrsFetch<{ resources?: Array<FormResource> }>(`${restBaseUrl}/form/${formUuid}?v=full`);
  const resources = data?.resources ?? [];
  const schema = await fetchClob(resources.find((resource) => resource.name === 'JSON schema'));
  if (!schema) {
    return undefined;
  }
  const translationsOf = (lang: string) =>
    resources.find((resource) => resource.name.endsWith(`_translations_${lang}`));
  let translations: Record<string, string> = {};
  try {
    const clob = await fetchClob(translationsOf(language) ?? translationsOf(language.split(/[-_]/)[0]));
    translations = clob?.translations ?? {};
  } catch {
    // Labels as written in the schema
  }
  return readFormSchema(schema, translations);
}

/** Several forms (each `formUuids` entry): the first one's entry wins. */
function merge(forms: Array<NurseFollowUpForm | undefined>): NurseFollowUpForm | undefined {
  const present = forms.filter(Boolean);
  if (!present.length) {
    return undefined;
  }
  return present.reduceRight((merged, form) => ({
    labels: { ...merged.labels, ...form.labels },
    answers: { ...merged.answers, ...form.answers },
    warnings: { ...merged.warnings, ...form.warnings },
  }));
}

export function useNurseFollowUpForm(formUuids: Array<string> | undefined, language: string | undefined) {
  const lang = language || 'en';
  const key = formUuids?.length ? ['uvl-nurse-follow-up-form', lang, ...formUuids] : null;
  const { data, error, isLoading } = useSWRImmutable(key, () =>
    Promise.all(formUuids.map((formUuid) => fetchForm(formUuid, lang))).then(merge),
  );
  return { form: data, error, isLoading };
}
