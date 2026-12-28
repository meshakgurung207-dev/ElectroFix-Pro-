import React, { useEffect, useState } from 'react';

interface AmountInputBaseProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'min' | 'max' | 'step'
  > {
  allowDecimal?: boolean;
}

export interface NumericAmountInputProps extends AmountInputBaseProps {
  value: number;
  onValueChange: (val: number) => void;
  onStringChange?: never;
  /** When true, displays empty string instead of '0' when value is 0 (default: true). */
  blankWhenZero?: boolean;
}

export interface StringAmountInputProps extends AmountInputBaseProps {
  value: string;
  onStringChange: (raw: string) => void;
  onValueChange?: never;
  blankWhenZero?: boolean;
}

export type AmountInputProps = NumericAmountInputProps | StringAmountInputProps;

function sanitizeDraft(raw: string, allowDecimal: boolean): string | null {
  if (raw === '') return '';
  const pattern = allowDecimal ? /^\d*\.?\d*$/ : /^\d*$/;
  if (!pattern.test(raw)) return null;
  return raw;
}

/**
 * Free-typing numeric/amount input using text + decimal/numeric inputMode.
 * Lets users clear to empty, type decimals smoothly, avoid stuck leading zeros,
 * avoid scroll-wheel changes, and avoid browser min/max/step lockouts while typing.
 */
export const AmountInput = React.forwardRef<HTMLInputElement, AmountInputProps>(
  (
    {
      value,
      allowDecimal = true,
      blankWhenZero = true,
      placeholder = '0',
      onFocus,
      onBlur,
      ...rest
    },
    ref
  ) => {
    const isStringMode = 'onStringChange' in rest && rest.onStringChange !== undefined;

    const formatExternal = (v: number | string): string => {
      if (typeof v === 'string') return v;
      if (!Number.isFinite(v)) return '';
      if (v === 0 && blankWhenZero) return '';
      return String(v);
    };

    const [draft, setDraft] = useState<string>(() => formatExternal(value));

    useEffect(() => {
      if (typeof value === 'string') {
        setDraft((prev) => (prev === value ? prev : value));
        return;
      }
      setDraft((prev) => {
        const parsedPrev = prev === '' || prev === '.' ? 0 : Number(prev);
        if (Number.isFinite(parsedPrev) && parsedPrev === value) {
          // Keep user's exact in-progress typing (e.g. "120.", "0", "")
          return prev;
        }
        return formatExternal(value);
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value, blankWhenZero]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const cleaned = sanitizeDraft(e.target.value, allowDecimal);
      if (cleaned === null) return;
      setDraft(cleaned);

      if (isStringMode && 'onStringChange' in rest && rest.onStringChange) {
        rest.onStringChange(cleaned);
      } else if ('onValueChange' in rest && rest.onValueChange) {
        const num = cleaned === '' || cleaned === '.' ? 0 : Number(cleaned);
        rest.onValueChange(Number.isFinite(num) ? Math.max(0, num) : 0);
      }
    };

    // Strip internal callback props before passing down to <input>
    const inputProps = { ...rest } as Record<string, unknown>;
    delete inputProps.onValueChange;
    delete inputProps.onStringChange;

    return (
      <input
        {...(inputProps as React.InputHTMLAttributes<HTMLInputElement>)}
        ref={ref}
        type="text"
        inputMode={allowDecimal ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={draft}
        placeholder={placeholder}
        onChange={handleChange}
        onFocus={onFocus}
        onBlur={onBlur}
      />
    );
  }
);

AmountInput.displayName = 'AmountInput';
