"use client";

import { useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";

type PasswordFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  autoComplete: "current-password" | "new-password";
  placeholder?: string;
};

export function PasswordField({ id, label, value, onChange, autoComplete, placeholder }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={id} className="field-label">{label}</label>
        <Button
          type="button"
          onClick={() => setVisible((current) => !current)}
          variant="ghost" size="sm" className="min-h-10"
          aria-controls={id}
          aria-pressed={visible}
        >
          {visible ? "Ocultar" : "Mostrar"}
        </Button>
      </div>
      <input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        onChange={onChange}
        required
        minLength={autoComplete === "new-password" ? 12 : undefined}
        autoComplete={autoComplete}
        placeholder={placeholder}
      />
    </div>
  );
}
