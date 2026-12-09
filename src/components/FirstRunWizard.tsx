import { ArrowLeft, ArrowRight, FolderOpen, HelpCircle, Upload, X } from 'lucide-react';
import { useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { TranslationKey } from '../i18n';

interface Props {
  t: Record<TranslationKey, string>;
  onSelectFile: () => void;
  onPaste: () => void;
  onTrySample: () => void;
  onOpenProjects: () => void;
  onOpenMcpSetupGuide: () => void;
  onOpenHelp: () => void;
  canInstall: boolean;
  onInstall: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onDismiss: () => void;
}

export default function FirstRunWizard({ t, onSelectFile, onPaste, onTrySample, onOpenProjects, onOpenMcpSetupGuide, onOpenHelp,
  canInstall, onInstall, onDismiss }: Props) {
  const [step, setStep] = useState(0);
  const steps = [
    [t.setupWizardImportTitle, t.setupWizardImportDescription],
    [t.setupWizardProjectTitle, t.setupWizardProjectDescription],
    [t.setupWizardClientTitle, t.setupWizardClientDescription],
  ];
  const [title, description] = steps[step]!;

  return <section className="first-run-wizard" aria-labelledby="first-run-wizard-title">
    <header className="first-run-wizard-heading">
      <div><span className="first-run-wizard-eyebrow">{t.setupWizardProgress.replace('{step}', String(step + 1)).replace('{total}', String(steps.length))}</span>
        <h2 id="first-run-wizard-title">{t.setupWizardTitle}</h2><p>{t.setupWizardIntro}</p></div>
      <button type="button" className="icon-button muted" aria-label={t.setupWizardDismiss} onClick={onDismiss}><X size={17} /></button>
    </header>
    <nav className="first-run-wizard-steps" aria-label={t.setupWizardStepsLabel}>
      {steps.map(([label], index) => <button type="button" key={label} aria-current={step === index ? 'step' : undefined}
        onClick={() => setStep(index)}><span>0{index + 1}</span>{label}</button>)}
    </nav>
    <div className="first-run-wizard-content" aria-live="polite">
      <h3>{title}</h3><p>{description}</p>
      {step === 0 && <p className="first-run-wizard-install">{t.setupWizardInstallHint}{' '}
        {canInstall && <button type="button" className="text-button" onClick={onInstall}>{t.installApp}</button>}
        <button type="button" className="text-button" onClick={onOpenHelp}><HelpCircle size={13} />{t.setupWizardInstallHelp}</button>
      </p>}
      <div className="first-run-wizard-actions" key={step}>
        {step === 0 ? <>
          <button type="button" className="button primary small" onClick={onSelectFile}><Upload size={14} />{t.setupWizardImportAction}</button>
          <button type="button" className="button secondary small" onClick={onPaste}>{t.setupWizardPasteAction}</button>
          <button type="button" className="text-button" onClick={onTrySample}>{t.setupWizardSampleAction}</button>
        </> : step === 1 ? <button type="button" className="button primary small" onClick={onOpenProjects}>
          <FolderOpen size={14} />{t.setupWizardProjectsAction}
        </button> : <button type="button" className="button primary small" onClick={onOpenMcpSetupGuide}>
          <FolderOpen size={14} />{t.setupWizardClientAction}
        </button>}
      </div>
    </div>
    <footer className="first-run-wizard-footer">
      <button type="button" className="text-button" disabled={step === 0} onClick={() => setStep(current => Math.max(0, current - 1))}>
        <ArrowLeft size={14} />{t.setupWizardPrevious}
      </button>
      <span aria-live="polite">{t.setupWizardProgress.replace('{step}', String(step + 1)).replace('{total}', String(steps.length))}</span>
      {step < steps.length - 1
        ? <button type="button" className="button secondary small" onClick={() => setStep(current => Math.min(steps.length - 1, current + 1))}>
          {t.setupWizardNext}<ArrowRight size={14} />
        </button>
        : <button type="button" className="button secondary small" onClick={onDismiss}>{t.setupWizardFinish}</button>}
    </footer>
  </section>;
}
