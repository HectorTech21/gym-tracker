"use client";

import { useState } from "react";
import { Button, Chips, Sheet, Stepper } from "@/components/ui";
import { stepDown, stepUp } from "@/lib/training/weights";
import type { Exercise, SetType } from "@/lib/types";

export interface SetDraft {
  weight: number | null;
  reps: number;
  set_type: SetType;
  rir: number | null;
}

export const SET_TYPE_OPTIONS: { value: SetType; label: string; className: string }[] = [
  { value: "effective", label: "Efectiva", className: "border-accent bg-accent/15 text-accent" },
  { value: "dropset", label: "Dropset", className: "border-drop bg-drop/15 text-drop" },
];

const RIR_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "—" },
  { value: 0, label: "0" },
  { value: 1, label: "1" },
  { value: 2, label: "2" },
  { value: 3, label: "3+" },
];

/** Hoja para apuntar o editar una serie. */
export function SetSheet({
  open,
  exercise,
  title,
  initial,
  rangeLabel,
  isEdit,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  exercise: Pick<Exercise, "name" | "load_type" | "weight_increment" | "weight_steps">;
  title?: string;
  initial: SetDraft;
  rangeLabel?: string | null;
  isEdit: boolean;
  onClose: () => void;
  onSave: (d: SetDraft & { weight: number }) => void;
  onDelete?: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title ?? exercise.name}>
      {open && (
        <SetForm
          exercise={exercise}
          initial={initial}
          rangeLabel={rangeLabel}
          isEdit={isEdit}
          onSave={onSave}
          onDelete={onDelete}
        />
      )}
    </Sheet>
  );
}

function SetForm({
  exercise,
  initial,
  rangeLabel,
  isEdit,
  onSave,
  onDelete,
}: {
  exercise: Pick<Exercise, "name" | "load_type" | "weight_increment" | "weight_steps">;
  initial: SetDraft;
  rangeLabel?: string | null;
  isEdit: boolean;
  onSave: (d: SetDraft & { weight: number }) => void;
  onDelete?: () => void;
}) {
  const [weight, setWeight] = useState<number>(initial.weight ?? 0);
  const [reps, setReps] = useState(initial.reps);
  const [type, setType] = useState<SetType>(initial.set_type);
  const [rir, setRir] = useState<number | null>(initial.rir);
  const perSide = exercise.load_type === "per_side";

  return (
    <div className="space-y-4">
      <Stepper
        label={perSide ? "Peso por lado" : "Peso"}
        value={weight}
        decimal
        autoEdit={initial.weight === null}
        suffix={perSide ? "kg/lado" : "kg"}
        onChange={setWeight}
        onDec={() => setWeight((w) => stepDown(w, exercise))}
        onInc={() => setWeight((w) => stepUp(w, exercise))}
      />
      <Stepper
        label={rangeLabel ? `Repeticiones (objetivo ${rangeLabel})` : "Repeticiones"}
        value={reps}
        onChange={setReps}
        onDec={() => setReps((r) => Math.max(0, r - 1))}
        onInc={() => setReps((r) => r + 1)}
      />
      <div>
        <div className="mb-1 text-sm text-muted">Tipo de serie</div>
        <Chips options={SET_TYPE_OPTIONS} value={type} onChange={setType} />
      </div>
      <div>
        <div className="mb-1 text-sm text-muted">RIR (opcional)</div>
        <Chips options={RIR_OPTIONS} value={rir} onChange={setRir} />
      </div>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        disabled={weight <= 0 || reps <= 0}
        onClick={() => onSave({ weight, reps, set_type: type, rir })}
      >
        {isEdit ? "Guardar cambios" : "Guardar serie"}
      </Button>
      {isEdit && onDelete && (
        <Button variant="danger" className="w-full" onClick={onDelete}>
          Borrar serie
        </Button>
      )}
    </div>
  );
}
