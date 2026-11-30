// Small helpers shared by API routes. Files under api/_lib are not exposed as routes by Vercel.

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export const error = (message: string, status: number) => json({ error: message }, status);

// Reads a required env var; throws so misconfiguration surfaces as 500 with a clear log
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

// Wraps a handler so unexpected exceptions become a JSON 500 instead of a crash
export const handle =
  (fn: (req: Request) => Promise<Response>) =>
  async (req: Request): Promise<Response> => {
    try {
      return await fn(req);
    } catch (e) {
      console.error(e);
      return error("Помилка сервера", 500);
    }
  };
