// @vitest-environment jsdom
// Report form behavior: prefill, live total, payload sent to API, alerts. API client is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../src/api/client", () => ({
  fetchLastIncome: vi.fn(),
  submitReport: vi.fn(),
}));

import AppForm from "../src/components/AppForm";
import { fetchLastIncome, submitReport } from "../src/api/client";
import { useFormStore, todayLocal } from "../src/store/formStore";

const fetchMock = vi.mocked(fetchLastIncome);
const submitMock = vi.mocked(submitReport);
let alertMock: ReturnType<typeof vi.fn>;

const startingCash = () => screen.getByLabelText("Сума на початок дня") as HTMLInputElement;
const dailyIncome = () => screen.getByLabelText("Прихід за день грн.") as HTMLInputElement;
const amounts = () => screen.getAllByLabelText("Сума") as HTMLInputElement[];
const descriptions = () => screen.getAllByLabelText("Опис") as HTMLInputElement[];
const categories = () => screen.getAllByLabelText("Категорія") as HTMLSelectElement[];
const send = () => screen.getByRole("button", { name: "Відправити звіт" });

// Renders form and waits for the initial "last income" request to settle
async function renderForm() {
  const user = userEvent.setup();
  render(<AppForm />);
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  return user;
}

beforeEach(() => {
  localStorage.clear();
  useFormStore.getState().clearForm();
  fetchMock.mockReset().mockResolvedValue({ date: "2026-11-28", dailyIncome: 399 });
  submitMock.mockReset().mockResolvedValue({ id: 391, totalExpenses: 200, endingCash: 1199 });
  alertMock = vi.fn();
  vi.stubGlobal("alert", alertMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Сума за вчорашній день / prefill", () => {
  it("shows last income and prefills empty starting cash", async () => {
    await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    expect(screen.getByText("Сума за вчорашній день")).toBeTruthy();
    expect(screen.getAllByText("399.00 грн.").length).toBeGreaterThan(0);
  });

  it("prefilled value can be changed by the user", async () => {
    const user = await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    await user.clear(startingCash());
    await user.type(startingCash(), "450");
    expect(startingCash().value).toBe("450");
  });

  it("does not overwrite starting cash kept in a draft", async () => {
    useFormStore.getState().setFormData({ startingCash: "2401" });
    await renderForm();
    expect(startingCash().value).toBe("2401");
  });

  it("hides the block and leaves field empty when there are no reports", async () => {
    fetchMock.mockResolvedValue(null);
    await renderForm();
    expect(screen.queryByText("Сума за вчорашній день")).toBeNull();
    expect(startingCash().value).toBe("");
  });

  it("form still works if loading last income fails", async () => {
    fetchMock.mockRejectedValue(new Error("network"));
    await renderForm();
    expect(screen.queryByText("Сума за вчорашній день")).toBeNull();
    expect(send()).toBeTruthy();
  });
});

describe("Сума на кінець дня", () => {
  it("updates live: start + income - expenses", async () => {
    const user = await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    await user.type(dailyIncome(), "1000");
    await user.type(amounts()[0], "200");
    expect(screen.getByText("1199.00 грн.")).toBeTruthy();
  });
});

describe("Відправити звіт", () => {
  it("sends numbers, drops fully empty rows, clears form and refreshes yesterday's sum", async () => {
    const user = await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    await user.type(dailyIncome(), "1000");
    await user.selectOptions(categories()[0], "Таксі");
    await user.type(descriptions()[0], "Юля");
    await user.type(amounts()[0], "200");
    await user.click(screen.getByRole("button", { name: /Додати витрату/ })); // empty 2nd row

    // After submit the just-sent report becomes "yesterday"
    fetchMock.mockResolvedValue({ date: todayLocal(), dailyIncome: 1000 });
    await user.click(send());

    expect(submitMock).toHaveBeenCalledWith({
      date: todayLocal(),
      startingCash: 399,
      dailyIncome: 1000,
      expenses: [{ category: "Таксі", description: "Юля", amount: 200 }],
    });
    expect(alertMock).toHaveBeenCalledWith("Звіт успішно відправлено!\nЗагальна сума: 1199.00");
    // form reset to one empty row, starting cash prefilled from the new report
    await waitFor(() => expect(startingCash().value).toBe("1000"));
    expect(dailyIncome().value).toBe("");
    expect(amounts()).toHaveLength(1);
    expect(amounts()[0].value).toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("allows a report without expenses", async () => {
    const user = await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    await user.type(dailyIncome(), "500");
    await user.click(send());
    expect(submitMock).toHaveBeenCalledWith(expect.objectContaining({ expenses: [] }));
  });

  it.each([
    ["income is empty", async () => {}],
    ["income is zero", async (u: ReturnType<typeof userEvent.setup>) => u.type(dailyIncome(), "0")],
    [
      "expense has description but no amount",
      async (u: ReturnType<typeof userEvent.setup>) => {
        await u.type(dailyIncome(), "500");
        await u.type(descriptions()[0], "молоко");
      },
    ],
  ])("blocks sending when %s", async (_, fill) => {
    const user = await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    await fill(user);
    await user.click(send());
    expect(alertMock).toHaveBeenCalledWith("Потрібно заповнити всі поля!");
    expect(submitMock).not.toHaveBeenCalled();
  });

  it("shows server error and keeps form data", async () => {
    submitMock.mockRejectedValue(new Error("Помилка сервера"));
    const user = await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    await user.type(dailyIncome(), "500");
    await user.click(send());
    expect(alertMock).toHaveBeenCalledWith("Не вдалося відправити звіт: Помилка сервера\n\nСпробуйте ще раз.");
    expect(dailyIncome().value).toBe("500");
  });

  it("adds Telegram warning to success message", async () => {
    submitMock.mockResolvedValue({
      id: 1,
      totalExpenses: 0,
      endingCash: 899,
      telegramError: "Звіт збережено, але не вдалося надіслати в Telegram",
    });
    const user = await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    await user.type(dailyIncome(), "500");
    await user.click(send());
    expect(alertMock).toHaveBeenCalledWith(
      "Звіт успішно відправлено!\nЗагальна сума: 899.00\n\nЗвіт збережено, але не вдалося надіслати в Telegram"
    );
  });
});

describe("Очистити форму", () => {
  it("clears fields and prefills starting cash again", async () => {
    const user = await renderForm();
    await waitFor(() => expect(startingCash().value).toBe("399"));
    await user.type(dailyIncome(), "500");
    await user.clear(startingCash());
    await user.type(startingCash(), "123");
    await user.click(screen.getByRole("button", { name: /Очистити форму/ }));
    expect(startingCash().value).toBe("399");
    expect(dailyIncome().value).toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(1); // reuses shown value, no new request
  });
});

describe("expense rows", () => {
  it("adds and removes rows; last row can't be removed", async () => {
    const user = await renderForm();
    const remove = () => screen.getAllByTitle("Видалити") as HTMLButtonElement[];
    expect(remove()[0].disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: /Додати витрату/ }));
    expect(amounts()).toHaveLength(2);
    await user.click(remove()[1]);
    expect(amounts()).toHaveLength(1);
  });
});
