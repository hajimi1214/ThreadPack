import { ArrowLeft, ArrowRight, FolderOpen, FolderPlus, HelpCircle, Upload, X } from 'lucide-react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { TranslationKey } from '../i18n';

interface Props {
  t: Record<TranslationKey, string>;
  step: number;
  onStepChange: (step: number) => void;
  busy: boolean;
  onSelectFile: () => void;
  onPaste: () => void;
  onTrySample: () => void;
  hasImportedConversation: boolean;
  onOpenProjects: () => void;
  onOpenMcpSetupGuide: () => void;
  onOpenHelp: () => void;
  canInstall: boolean;
  onInstall: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onDismiss: () => void;
}

export default function FirstRunWizard({ t, step, onStepChange, busy, onSelectFile, onPaste, onTrySample, hasImportedConversation, onOpenProjects, onOpenMcpSetupGuide, onOpenHelp,
  canInstall, onInstall, onDismiss }: Props) {
  const steps = [
    [t.setupWizardImportTitle, t.setupWizardImportDescription],
    [t.setupWizardProjectTitle, t.setupWizardProjectDescription],
    [t.setupWizardClientTitle, t.setupWizardClientDescription],
  ];
  const [title, description] = steps[step]!;

  return <section className="first-run-wizard" aria-labelledby="first-run-wizard-title" aria-busy={busy}>
    <header className="first-run-wizard-heading">
      <div><span className="first-run-wizard-eyebrow">{t.setupWizardProgress.replace('{step}', String(step + 1)).replace('{total}', String(steps.length))}</span>
        <h2 id="first-run-wizard-title">{t.setupWizardTitle}</h2><p>{t.setupWizardIntro}</p></div>
      <button type="button" className="icon-button muted" aria-label={t.setupWizardDismiss} disabled={busy} onClick={onDismiss}><X size={17} /></button>
    </header>
    <nav className="first-run-wizard-steps" aria-label={t.setupWizardStepsLabel}>
      {steps.map(([label], index) => <button type="button" key={label} aria-current={step === index ? 'step' : undefined}
        disabled={busy} onClick={() => onStepChange(index)}><span>0{index + 1}</span>{label}</button>)}
    </nav>
    <div className="first-run-wizard-content" aria-live="polite">
      <h3>{title}</h3><p>{description}</p>
      {step === 0 && <p className="first-run-wizard-install">{t.setupWizardInstallHint}{' '}
        {canInstall && <button type="button" className="text-button" disabled={busy} onClick={onInstall}>{t.installApp}</button>}
        <button type="button" className="text-button" disabled={busy} onClick={onOpenHelp}><HelpCircle size={13} />{t.setupWizardInstallHelp}</button>
      </p>}
      <div className="first-run-wizard-actions" key={step}>
        {step === 0 ? <>
          <button type="button" className="button primary small" disabled={busy} onClick={onSelectFile}><Upload size={14} />{t.setupWizardImportAction}</button>
          <button type="button" className="button secondary small" disabled={busy} onClick={onPaste}>{t.setupWizardPasteAction}</button>
          <button type="button" className="text-button" disabled={busy} onClick={onTrySample}>{t.setupWizardSampleAction}</button>
        </> : step === 1 ? <button type="button" className="button primary small" disabled={busy} onClick={onOpenProjects}>
          {hasImportedConversation ? <FolderPlus size={14} /> : <FolderOpen size={14} />}
          {hasImportedConversation ? t.setupWizardCreateProjectFromConversation : t.setupWizardProjectsAction}
        </button> : <button type="button" className="button primary small" disabled={busy} onClick={onOpenMcpSetupGuide}>
          <FolderOpen size={14} />{t.setupWizardClientAction}
        </button>}
      </div>
    </div>
    <footer className="first-run-wizard-footer">
      <button type="button" className="text-button" disabled={busy || step === 0} onClick={() => onStepChange(Math.max(0, step - 1))}>
        <ArrowLeft size={14} />{t.setupWizardPrevious}
      </button>
      <span aria-live="polite">{t.setupWizardProgress.replace('{step}', String(step + 1)).replace('{total}', String(steps.length))}</span>
      {step < steps.length - 1
        ? <button type="button" className="button secondary small" disabled={busy} onClick={() => onStepChange(Math.min(steps.length - 1, step + 1))}>
          {t.setupWizardNext}<ArrowRight size={14} />
        </button>
        : <button type="button" className="button secondary small" disabled={busy} onClick={onDismiss}>{t.setupWizardFinish}</button>}
    </footer>
  </section>;
}
