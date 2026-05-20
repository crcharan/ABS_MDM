import { Fragment } from 'react';
import type { Operation, Page } from '../types';

interface StepDef {
  label: string;
  page: Page;
}

function getSteps(operation: Operation | null): StepDef[] {
  if (operation === 'update-settings') {
    return [
      { label: 'Operation', page: 'landing' },
      { label: 'Environment', page: 'environments' },
      { label: 'Settings', page: 'system-settings' },
    ];
  }
  if (operation === 'initial-sync' || operation === 'delta-sync') {
    return [
      { label: 'Operation', page: 'landing' },
      { label: 'Environments', page: 'environments' },
      { label: 'Tables', page: 'tables' },
      { label: 'Key Columns', page: 'key-columns' },
      { label: 'Review', page: 'review' },
    ];
  }
  // find-difference: no key-columns step needed (read-only operation)
  return [
    { label: 'Operation', page: 'landing' },
    { label: 'Environments', page: 'environments' },
    { label: 'Tables', page: 'tables' },
    { label: 'Review', page: 'review' },
  ];
}

const CheckIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

interface StepperProps {
  currentPage: Page;
  operation: Operation | null;
}

export function Stepper({ currentPage, operation }: StepperProps) {
  const steps = getSteps(operation);
  const currentIdx = steps.findIndex((s) => s.page === currentPage);

  return (
    <div className="stepper">
      {steps.map((step, i) => {
        const isDone = i < currentIdx;
        const isActive = i === currentIdx;
        return (
          <Fragment key={step.page}>
            <div className="stepper-item">
              <div
                className={`stepper-circle${isActive ? ' active' : isDone ? ' done' : ''}`}
              >
                {isDone ? <CheckIcon /> : i + 1}
              </div>
              <span
                className={`stepper-label${isActive ? ' active' : isDone ? ' done' : ''}`}
              >
                {step.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div className={`stepper-line${isDone ? ' done' : ''}`} />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
