import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { CATEGORIES, DEFAULT_CATEGORY } from "../../shared/report";

// Form keeps raw input strings; they're parsed to numbers on submit
export interface Expense {
  id: number;
  category: string;
  description: string;
  amount: string;
}

interface FormData {
  date: string;
  startingCash: string;
  dailyIncome: string;
}

interface FormStore {
  formData: FormData;
  expenses: Expense[];
  setFormData: (data: Partial<FormData>) => void;
  addExpense: () => void;
  removeExpense: (id: number) => void;
  updateExpense: (id: number, field: "category" | "description" | "amount", value: string) => void;
  clearForm: () => void;
}

// Local date YYYY-MM-DD (toISOString() would give UTC and be off by a day after midnight in Kyiv)
export const todayLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const newExpense = (): Expense => ({
  id: Date.now() + Math.random(),
  category: DEFAULT_CATEGORY,
  description: "",
  amount: "",
});

const getInitialFormData = (): FormData => ({
  date: todayLocal(),
  startingCash: "",
  dailyIncome: "",
});

/**
 * Value for "Сума на початок дня": prefilled from "Сума за вчорашній день",
 * but never overwrites what the user already typed (field stays editable).
 */
export const prefillStartingCash = (current: string, lastIncome: number | null) =>
  current.trim() === "" && lastIncome ? String(lastIncome) : current;

// True if user hasn't typed anything yet
export const isFormEmpty = (s: Pick<FormStore, "formData" | "expenses">) =>
  !s.formData.startingCash &&
  !s.formData.dailyIncome &&
  s.expenses.every((e) => !e.amount && !e.description);

/**
 * v0 -> v1 storage migration. Keeps staff's unsent draft; only drops totalExpenses
 * and replaces categories not in the list (v0 default "Закупка Продуктов" wasn't).
 */
export function migrateFormState(persisted: unknown): Pick<FormStore, "formData" | "expenses"> {
  const old = (persisted ?? {}) as { formData?: Partial<FormData>; expenses?: Partial<Expense>[] };
  const initial = getInitialFormData();
  const formData: FormData = {
    date: typeof old.formData?.date === "string" ? old.formData.date : initial.date,
    startingCash: String(old.formData?.startingCash ?? ""),
    dailyIncome: String(old.formData?.dailyIncome ?? ""),
  };
  const expenses: Expense[] = (Array.isArray(old.expenses) ? old.expenses : []).map((e) => ({
    ...newExpense(),
    ...(typeof e.id === "number" ? { id: e.id } : {}),
    category: (CATEGORIES as readonly string[]).includes(e.category ?? "")
      ? (e.category as string)
      : DEFAULT_CATEGORY,
    description: String(e.description ?? ""),
    amount: String(e.amount ?? ""),
  }));
  return { formData, expenses: expenses.length ? expenses : [newExpense()] };
}

export const useFormStore = create<FormStore>()(
  persist(
    (set) => ({
      formData: getInitialFormData(),
      expenses: [newExpense()],

      setFormData: (data) => set((state) => ({ formData: { ...state.formData, ...data } })),

      addExpense: () => set((state) => ({ expenses: [...state.expenses, newExpense()] })),

      removeExpense: (id) =>
        set((state) => ({ expenses: state.expenses.filter((e) => e.id !== id) })),

      updateExpense: (id, field, value) =>
        set((state) => ({
          expenses: state.expenses.map((e) => (e.id === id ? { ...e, [field]: value } : e)),
        })),

      clearForm: () => set({ formData: getInitialFormData(), expenses: [newExpense()] }),
    }),
    {
      name: "cafe-expenses-form-storage",
      storage: createJSONStorage(() => localStorage),
      // v1: dropped totalExpenses, fixed default category
      version: 1,
      migrate: (persisted) => migrateFormState(persisted),
      // Untouched draft from a previous day -> move it to today
      onRehydrateStorage: () => (state) => {
        if (state && isFormEmpty(state) && state.formData.date !== todayLocal()) {
          state.setFormData({ date: todayLocal() });
        }
      },
    }
  )
);
