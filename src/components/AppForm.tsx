import { Plus, X, Calculator, Coffee, Trash2, ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchLastIncome, submitReport } from "../api/client";
import { prefillStartingCash, useFormStore } from "../store/formStore";
import { CATEGORIES, calcEndingCash, validateReport } from "../../shared/report";
import type { ReportInput } from "../../shared/report";

// "" -> NaN so validation reports the empty field
const toNumber = (s: string) => (s.trim() === "" ? NaN : Number(s));

const inputCls =
  "w-full px-2 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 transition-colors";
const cellInputCls =
  "w-full px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-amber-500 focus:border-amber-500";

function AppForm() {
  const { formData, expenses, setFormData, addExpense, removeExpense, updateExpense, clearForm } =
    useFormStore();

  const [lastIncome, setLastIncome] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Prefill empty "Сума на початок дня" with given value; user can still edit it
  const applyPrefill = (income: number | null) => {
    const current = useFormStore.getState().formData.startingCash;
    const next = prefillStartingCash(current, income);
    if (next !== current) setFormData({ startingCash: next });
  };

  // Load last submitted report's daily income ("Сума за вчорашній день") and prefill starting cash
  const loadLastIncome = () =>
    fetchLastIncome()
      .then((r) => {
        const income = r?.dailyIncome ?? null;
        setLastIncome(income);
        applyPrefill(income);
      })
      .catch((e) => console.error("Error fetching last income:", e));

  useEffect(() => {
    loadLastIncome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clear button: reset form, then prefill again from the value already shown
  const handleClear = () => {
    clearForm();
    applyPrefill(lastIncome);
  };

  // Form strings -> API payload. Fully empty rows are ignored (a day may have no expenses).
  const buildReport = (): ReportInput => ({
    date: formData.date,
    startingCash: toNumber(formData.startingCash),
    dailyIncome: toNumber(formData.dailyIncome),
    expenses: expenses
      .filter((e) => e.amount.trim() !== "" || e.description.trim() !== "")
      .map((e) => ({ category: e.category, description: e.description, amount: toNumber(e.amount) })),
  });

  // Live total; NaN fields count as 0 while typing
  const endingCash = (() => {
    const r = buildReport();
    const z = (n: number) => (Number.isFinite(n) ? n : 0);
    return calcEndingCash({
      ...r,
      startingCash: z(r.startingCash),
      dailyIncome: z(r.dailyIncome),
      expenses: r.expenses.map((e) => ({ ...e, amount: z(e.amount) })),
    });
  })();

  const handleSave = async () => {
    // Same validation as the server; message kept from the original version
    const v = validateReport(buildReport());
    if (!v.ok) {
      alert("Потрібно заповнити всі поля!");
      return;
    }

    setIsLoading(true);
    try {
      const res = await submitReport(v.report);
      // Same success message as before; extra line only if Telegram failed (report is saved anyway)
      alert(
        `Звіт успішно відправлено!\nЗагальна сума: ${res.endingCash.toFixed(2)}` +
          (res.telegramError ? `\n\n${res.telegramError}` : "")
      );
      // Clear form after successful submission, then refresh "yesterday" from the report just sent
      // (staff sometimes send yesterday's and today's reports one after another)
      clearForm();
      loadLastIncome();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.error("Error sending report:", e);
      // Server message (e.g. validation error) + hint to retry; form data is kept
      alert(`Не вдалося відправити звіт: ${message}\n\nСпробуйте ще раз.`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 to-orange-100 p-2 sm:p-4 text-gray-900">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-t-xl shadow-sm p-3 sm:p-4 border-b border-gray-200">
          <div className="flex items-center gap-2 sm:gap-3">
            <Coffee className="text-amber-600" size={28} />
            <h1 className="text-xl sm:text-2xl font-bold text-gray-800">Termos Cafe Report</h1>
          </div>
        </div>

        <div className="bg-white shadow-lg rounded-b-xl">
          {/* Basic Information Section */}
          <div className="p-3 sm:p-5 border-b border-gray-200">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="report-date" className="block text-sm font-medium text-gray-700 mb-2">Дата Звіту</label>
                <input
                  id="report-date"
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData({ date: e.target.value })}
                  className={inputCls}
                  required
                />
              </div>

              <div>
                <label htmlFor="starting-cash" className="block text-sm font-medium text-gray-700 mb-2">
                  Сума на початок дня
                </label>
                <input
                  id="starting-cash"
                  type="number"
                  value={formData.startingCash}
                  onChange={(e) => setFormData({ startingCash: e.target.value })}
                  placeholder="0.00"
                  step="0.01"
                  min="0"
                  className={inputCls}
                  required
                />
              </div>
            </div>
            <div>
              <label htmlFor="daily-income" className="block text-sm font-medium text-gray-700 mb-2 mt-4">
                Прихід за день грн.
              </label>
              <input
                id="daily-income"
                type="number"
                value={formData.dailyIncome}
                onChange={(e) => setFormData({ dailyIncome: e.target.value })}
                placeholder="0.00"
                step="0.01"
                min="0"
                className={inputCls}
                required
              />
            </div>
          </div>

          {/* Expenses Section */}
          <div className="p-3 sm:p-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 sm:mb-6 gap-3">
              <h2 className="text-lg font-semibold text-gray-800">Витрати</h2>
              <button
                onClick={addExpense}
                className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-green-600 text-white text-sm sm:text-base rounded-lg hover:bg-green-700 transition-colors shadow-sm cursor-pointer w-full sm:w-auto justify-center"
              >
                <Plus size={18} />
                Додати витрату
              </button>
            </div>

            {/* Expenses Table */}
            <div className="bg-gray-50 rounded-lg overflow-hidden">
              <div className="overflow-x-auto -mx-3 sm:mx-0">
                <table className="w-full min-w-[600px]">
                  <thead>
                    <tr className="bg-gray-100">
                      <th className="px-2 sm:px-3 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-gray-700 w-3/12">
                        Категорія
                      </th>
                      <th className="px-2 sm:px-3 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-gray-700 w-6/12">
                        Опис
                      </th>
                      <th className="px-2 sm:px-3 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-gray-700 w-2/12">
                        Сума
                      </th>
                      <th className="px-1 sm:px-2 py-2 sm:py-3 w-1/12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {expenses.map((expense) => (
                      <tr key={expense.id} className="hover:bg-white transition-colors">
                        <td className="px-1 sm:px-2 py-2 sm:py-3">
                          {/* Native arrow hidden (appearance-none) and replaced with an icon
                              that respects padding; pr-8 keeps text clear of the icon */}
                          <div className="relative">
                            <select
                              aria-label="Категорія"
                              value={expense.category}
                              onChange={(e) => updateExpense(expense.id, "category", e.target.value)}
                              className={`${cellInputCls} bg-white appearance-none pr-8 cursor-pointer`}
                            >
                              {CATEGORIES.map((category) => (
                                <option key={category} value={category}>
                                  {category}
                                </option>
                              ))}
                            </select>
                            <ChevronDown
                              size={16}
                              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500"
                            />
                          </div>
                        </td>
                        <td className="px-1 sm:px-2 py-2 sm:py-3">
                          <input
                            aria-label="Опис"
                            type="text"
                            value={expense.description}
                            onChange={(e) =>
                              updateExpense(expense.id, "description", e.target.value)
                            }
                            placeholder="Опис..."
                            className={cellInputCls}
                          />
                        </td>
                        <td className="px-1 sm:px-3 py-2">
                          <input
                            aria-label="Сума"
                            type="number"
                            value={expense.amount}
                            onChange={(e) => updateExpense(expense.id, "amount", e.target.value)}
                            placeholder="0.00"
                            step="0.01"
                            min="0"
                            className={cellInputCls}
                          />
                        </td>
                        <td className="px-1 py-2 sm:py-3 text-center">
                          <button
                            onClick={() => removeExpense(expense.id)}
                            disabled={expenses.length === 1}
                            className="p-1.5 sm:p-2 text-red-600 hover:text-red-800 hover:bg-red-50 rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Видалити"
                          >
                            <X size={14} className="sm:w-4 sm:h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-3 sm:gap-4 mt-4 sm:mt-6">
              {/* Last submitted report's daily income (unchanged from n8n version) */}
              {lastIncome ? (
                <div className="bg-gradient-to-r from-green-500 to-green-600 text-white p-3 sm:p-4 rounded-lg shadow-lg">
                  <div className="flex items-center gap-2 mb-1">
                    <Calculator size={16} className="sm:w-[18px] sm:h-[18px]" />
                    <span className="text-xs sm:text-sm font-medium">Сума за вчорашній день</span>
                  </div>
                  <div className="text-xl sm:text-2xl font-bold">{lastIncome.toFixed(2)} грн.</div>
                </div>
              ) : null}

              {/* Total Section */}
              <div className="bg-gradient-to-r from-amber-500 to-orange-500 text-white p-3 sm:p-4 rounded-lg shadow-lg">
                <div className="flex items-center gap-2 mb-1">
                  <Calculator size={16} className="sm:w-[18px] sm:h-[18px]" />
                  <span className="text-xs sm:text-sm font-medium">Сума на кінець дня</span>
                </div>
                <div className="text-xl sm:text-2xl font-bold">{endingCash.toFixed(2)} грн.</div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-8 flex flex-col sm:flex-row justify-center gap-4">
              <button
                onClick={handleSave}
                disabled={isLoading}
                className="px-8 py-3 bg-green-600 text-white font-semibold rounded-lg hover:bg-green-700 transition-colors shadow-md hover:shadow-lg disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-2 hover:cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Відправляємо звіт...
                  </>
                ) : (
                  "Відправити звіт"
                )}
              </button>
              <button
                onClick={handleClear}
                disabled={isLoading}
                className="px-8 py-3 bg-red-600 text-white font-semibold rounded-lg hover:bg-red-700 transition-colors shadow-md hover:shadow-lg disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-2 hover:cursor-pointer"
              >
                <Trash2 size={18} />
                Очистити форму
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AppForm;
