import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Icon } from './Icon';

/** Ported from _ds_bundle.js's Input.jsx. */

interface SharedProps {
  label?: string;
  hint?: string;
  error?: string;
  icon?: string;
  /** Monospace, for anything a person reads or types exactly (IDs, keys, codes). */
  mono?: boolean;
  id?: string;
  className?: string;
}

export interface InputProps extends SharedProps, Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  multiline?: false;
}

export interface TextareaProps extends SharedProps, Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  multiline: true;
  rows?: number;
}

export function Input(props: InputProps | TextareaProps) {
  const { label, hint, error, icon, mono = false, id, multiline = false, className = '', ...rest } = props;
  const autoId = useId();
  const fieldId = id ?? autoId;
  // Never leave a field without a name: with no visible label, the placeholder names it for screen readers.
  const accessibleName = rest['aria-label'] ?? (!label ? rest.placeholder : undefined);
  const cls = (base: string) => `${base}${error ? ' crd-input--invalid' : ''}${mono ? ' crd-input--mono' : ''}`;

  const control = multiline ? (
    <textarea id={fieldId} rows={(rest as TextareaProps).rows ?? 3} className={cls('crd-textarea')} {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)} aria-label={accessibleName} />
  ) : (
    <input id={fieldId} className={cls('crd-input')} {...(rest as InputHTMLAttributes<HTMLInputElement>)} aria-label={accessibleName} />
  );

  return (
    <div className={`crd-field ${className}`}>
      {label && (
        <label className="crd-label" htmlFor={fieldId}>
          {label}
        </label>
      )}
      {icon && !multiline ? (
        <span className="crd-input-wrap crd-input-wrap--icon">
          <Icon name={icon} size={15} />
          {control}
        </span>
      ) : (
        control
      )}
      {(error || hint) && <span className={`crd-hint${error ? ' crd-hint--error' : ''}`}>{error || hint}</span>}
    </div>
  );
}
