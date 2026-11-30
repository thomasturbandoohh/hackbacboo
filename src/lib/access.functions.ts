import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { claimAdministrator, hasAdministrator } from "./access.server";

/** Public: only says whether the panel already has its administrator. */
export const getAccessStatus = createServerFn({ method: "GET" }).handler(async () => ({
  claimed: await hasAdministrator(),
}));

const credentials = z.object({
  email: z.string().trim().toLowerCase().regex(/^[^@\s]+@gmail\.com$/).max(120),
  password: z.string().min(8).max(128),
});

/** Public by design: works only while no account exists, then refuses forever. */
export const claimAccess = createServerFn({ method: "POST" })
  .inputValidator((d) => credentials.parse(d))
  .handler(async ({ data }) => ({ created: await claimAdministrator(data.email, data.password) }));
