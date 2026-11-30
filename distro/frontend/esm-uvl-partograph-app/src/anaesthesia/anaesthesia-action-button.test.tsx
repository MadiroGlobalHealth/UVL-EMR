import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActionMenuButton2, useConfig, useOpenmrsFetchAll } from '@openmrs/esm-framework';
import { useActionMenuButtonLaunchProps } from '@openmrs/esm-patient-common-lib';
import AnaesthesiaActionButton, { anaesthesiaReadingWorkspace } from './anaesthesia-action-button.component';

vi.mock('@openmrs/esm-patient-common-lib', () => ({
  useActionMenuButtonLaunchProps: vi.fn(),
}));

const mockLaunchProps = vi.mocked(useActionMenuButtonLaunchProps);

// Synthetic ids: no real form, patient or visit.
const groupProps = {
  patient: { id: 'patient-uuid' } as fhir.Patient,
  patientUuid: 'patient-uuid',
  visitContext: null,
  mutateVisitContext: () => {},
  showPatientBanner: 'tabletOnly' as const,
};

const anaesthesia = {
  encounterTypeUuid: 'monitoring-type',
  readingGroupConcept: 'group',
  readingTimeConcept: 'time',
  concepts: {},
  readingFormUuid: 'monitoring-form',
  readingsPerForm: 12,
  gapHours: 12,
  minimumHours: 2,
};

function renderButton(config: object, encounters?: Array<object>) {
  vi.mocked(useConfig).mockReturnValue({ anaesthesia: config });
  vi.mocked(useOpenmrsFetchAll).mockReturnValue({ data: encounters, error: undefined, isLoading: false, mutate: vi.fn() } as any);
  mockLaunchProps.mockImplementation((_, workspaceName, workspaceProps) => ({
    workspaceToLaunch: { workspaceName, workspaceProps, windowProps: null },
    onBeforeWorkspaceLaunch: vi.fn(),
  }));
  render(<AnaesthesiaActionButton groupProps={groupProps} />);
  return mockLaunchProps.mock.lastCall?.[2] as { form: { uuid: string; name: string }; encounterUuid?: string };
}

describe('AnaesthesiaActionButton', () => {
  it('opens the Anaesthesia Monitoring form, titled as the chart, in the form entry workspace', () => {
    const props = renderButton(anaesthesia, []);

    expect(screen.getByRole('button', { name: /anaesthesia/i })).toBeInTheDocument();
    expect(props.form).toMatchObject({ uuid: 'monitoring-form', name: 'Anaesthesia monitoring' });
    expect(props.encounterUuid).toBeUndefined();
    expect(vi.mocked(ActionMenuButton2).mock.calls[0][0]).toMatchObject({
      workspaceToLaunch: { workspaceName: anaesthesiaReadingWorkspace },
    });
  });

  it('reopens the current operation’s record so the next reading joins the ones before it', () => {
    const recent = new Date(Date.now() - 30 * 60000).toISOString();
    const props = renderButton(anaesthesia, [
      {
        uuid: 'current-operation',
        encounterDatetime: recent,
        encounterType: { uuid: 'monitoring-type' },
        form: { uuid: 'monitoring-form' },
        obs: [{ concept: { uuid: 'group' }, value: null, groupMembers: [{ concept: { uuid: 'time' }, value: recent }] }],
      },
    ]);
    expect(props.encounterUuid).toBe('current-operation');
  });

  it('does not fetch for a one-reading form, and is not shown without a form', () => {
    renderButton({ ...anaesthesia, readingFormUuid: 'reading-form', readingsPerForm: 1 });
    expect(vi.mocked(useOpenmrsFetchAll)).toHaveBeenLastCalledWith(null);

    renderButton({ ...anaesthesia, readingFormUuid: '' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
