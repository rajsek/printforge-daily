import { limitsView } from "../src/limits.ts";
export function GET(): Response { return Response.json({ ok: 4, f: typeof limitsView }); }
