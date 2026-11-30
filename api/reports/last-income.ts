// GET /api/reports/last-income — daily income of the last submitted report ("Сума за вчорашній день")
import { handle, json } from "../_lib/http.js";
import { getLastIncome } from "../_lib/db.js";

// null when there are no reports at all
export const GET = handle(async () => json(await getLastIncome()));
