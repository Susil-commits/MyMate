import { useState, InputHTMLAttributes, forwardRef, ReactNode } from "react";
import { HiEye, HiEyeOff } from "react-icons/hi";

export interface PasswordFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: ReactNode;
  containerClassName?: string;
  matchSuccess?: boolean;
  accentColor?: "blue" | "green" | "purple" | "gray";
}

const ACCENT_STYLES = {
  blue: { focusRing: "focus:ring-blue-500/20 focus:border-blue-500" },
  green: { focusRing: "focus:ring-emerald-500/20 focus:border-emerald-500" },
  purple: { focusRing: "focus:ring-slate-500/20 focus:border-slate-500" },
  gray: { focusRing: "focus:ring-slate-500/20 focus:border-slate-500" },
};

export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(
  (
    {
      id,
      label,
      error,
      helperText,
      leftIcon,
      className = "",
      containerClassName = "",
      matchSuccess,
      accentColor = "blue",
      disabled,
      ...props
    },
    ref
  ) => {
    const [showPassword, setShowPassword] = useState(false);
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, "-") : undefined);
    const accent = ACCENT_STYLES[accentColor] || ACCENT_STYLES.blue;

    let borderAndRingClass = `border-slate-200 dark:border-slate-700 ${accent.focusRing}`;
    if (error) {
      borderAndRingClass =
        "border-rose-500 focus:ring-rose-500/20 focus:border-rose-500 text-rose-900 dark:text-rose-200";
    } else if (matchSuccess) {
      borderAndRingClass =
        "border-emerald-500 focus:ring-emerald-500/20 focus:border-emerald-500";
    }

    return (
      <div className={`w-full ${containerClassName}`}>
        {label && (
          <label
            htmlFor={inputId}
            className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none flex items-center justify-center">
              {leftIcon}
            </div>
          )}
          <input
            {...props}
            ref={ref}
            id={inputId}
            disabled={disabled}
            type={showPassword ? "text" : "password"}
            className={`w-full ${leftIcon ? "pl-11" : "pl-4"} pr-11 py-2.5 bg-slate-50 dark:bg-slate-800/70 border ${borderAndRingClass} rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 outline-none transition-colors text-sm ${className}`}
          />
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <HiEyeOff className="w-4 h-4" /> : <HiEye className="w-4 h-4" />}
          </button>
        </div>
        {error && <p className="text-rose-500 text-xs mt-1.5 font-medium">{error}</p>}
        {!error && matchSuccess && (
          <p className="text-emerald-600 dark:text-emerald-400 text-xs mt-1.5 font-medium">
            Passwords match
          </p>
        )}
        {!error && !matchSuccess && helperText && (
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5">{helperText}</p>
        )}
      </div>
    );
  }
);

PasswordField.displayName = "PasswordField";
export default PasswordField;
