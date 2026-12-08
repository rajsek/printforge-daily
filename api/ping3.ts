import cfgJson from "../config/config.json" with { type: "json" };
export function GET(): Response { return Response.json({ ok: 3, r: (cfgJson as any).buttons.repo }); }
