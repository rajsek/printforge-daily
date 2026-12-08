import { parseInput } from "../src/caps";
export function GET(): Response { return Response.json({ ok: 2, f: typeof parseInput }); }
