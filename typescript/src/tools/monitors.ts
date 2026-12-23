/**
 * Hotel price monitors: following one property's price over time.
 *
 * The search tools answer "what is available now". These answer "what has this
 * cost over the last month, and is today's price a good one" - which no single
 * search can, because a search has no memory. A monitor is one property and
 * one stay, re-priced by Ktemia on a schedule and kept as a series.
 *
 * Prose comes from `spec/tools.json`; only the zod schemas are local.
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { KtemiaClient, KtemiaError } from "../client.js";
import { describe, param, tool, values } from "../spec.js";
import { compact, fail, idString, ok } from "../result.js";

/**
 * The checks-a-day values a monitor may ask for.
 *
 * Ktemia runs the monitor job on four six-hourly slots, which 1, 2 and 4
 * divide evenly; 3 would not, so it is not offered.
 */
function checksPerDay() {
  return z.union([z.literal(1), z.literal(2), z.literal(4)]);
}

/**
 * A monitor id, as issued by `ktemia_watch_hotel_price`.
 *
 * Matched against its real shape rather than taken as any string: the id goes
 * into the request path, so a model that passes a hotel name - or a path of
 * its own invention - should be refused here instead of reaching the API as a
 * different URL.
 */
function monitorId() {
  return z
    .string()
    .regex(
      /^mon_[A-Za-z0-9_-]{6,32}$/,
      "A monitor id looks like 'mon_8Kq2wR4tZ1xV'. Get one from " +
        "ktemia_list_hotel_monitors; a hotel name or a hotelId is not one.",
    );
}

export function registerMonitorTools(
  server: McpServer,
  getClient: () => KtemiaClient,
) {
  // ── Price one property now ───────────────────────────────────────────────
  const price = tool("ktemia_get_hotel_price");
  server.registerTool(
    price.name,
    {
      title: price.title,
      description: describe(price.name, [
        "propertyIdNote",
        "askDoNotGuessNote",
        "quotaNote",
        "searchNotBookNote",
      ]),
      inputSchema: z.object({
        hotelId: idString().describe(param(price.name, "hotelId")),
        checkin: z.string().describe(param(price.name, "checkin")),
        checkout: z.string().describe(param(price.name, "checkout")),
        adults: z
          .number()
          .int()
          .min(1)
          .max(16)
          .optional()
          .describe(param(price.name, "adults")),
        rooms: z
          .number()
          .int()
          .min(1)
          .max(8)
          .optional()
          .describe(param(price.name, "rooms")),
        childAges: z
          .array(z.number().int().min(0).max(17))
          .optional()
          .describe(param(price.name, "childAges")),
        country: z
          .string()
          .length(2)
          .optional()
          .describe(param(price.name, "country")),
      }).strict(),
      annotations: price.annotations,
    },
    async (args: Record<string, unknown>) => {
      try {
        return ok(
          await getClient().get<Record<string, unknown>>(
            "/hotels/price",
            compact(args),
          ),
        );
      } catch (error) {
        return fail(error);
      }
    },
  );

  // ── Start following ──────────────────────────────────────────────────────
  const watch = tool("ktemia_watch_hotel_price");
  server.registerTool(
    watch.name,
    {
      title: watch.title,
      description: describe(watch.name, [
        "propertyIdNote",
        "monitorNote",
        "monitorCostNote",
        "askDoNotGuessNote",
        "quotaNote",
      ]),
      inputSchema: z.object({
        hotelId: idString().describe(param(watch.name, "hotelId")),
        checkin: z.string().describe(param(watch.name, "checkin")),
        checkout: z.string().describe(param(watch.name, "checkout")),
        adults: z
          .number()
          .int()
          .min(1)
          .max(16)
          .optional()
          .describe(param(watch.name, "adults")),
        rooms: z
          .number()
          .int()
          .min(1)
          .max(8)
          .optional()
          .describe(param(watch.name, "rooms")),
        childAges: z
          .array(z.number().int().min(0).max(17))
          .optional()
          .describe(param(watch.name, "childAges")),
        country: z
          .string()
          .length(2)
          .optional()
          .describe(param(watch.name, "country")),
        label: z
          .string()
          .max(80)
          .optional()
          .describe(param(watch.name, "label")),
        checksPerDay: checksPerDay()
          .optional()
          .describe(param(watch.name, "checksPerDay")),
        targetPrice: z
          .number()
          .positive()
          .optional()
          .describe(param(watch.name, "targetPrice")),
        reportChannel: z
          .enum(values("reportChannel"))
          .optional()
          .describe(param(watch.name, "reportChannel")),
        reportCadence: z
          .enum(values("reportCadence"))
          .optional()
          .describe(param(watch.name, "reportCadence")),
      }).strict(),
      annotations: watch.annotations,
    },
    async (args: Record<string, unknown>) => {
      try {
        return ok(
          await getClient().post<Record<string, unknown>>(
            "/hotels/monitors",
            compact(args),
          ),
        );
      } catch (error) {
        return fail(error);
      }
    },
  );

  // ── List ─────────────────────────────────────────────────────────────────
  const list = tool("ktemia_list_hotel_monitors");
  server.registerTool(
    list.name,
    {
      title: list.title,
      description: describe(list.name, ["monitorNote", "quotaNote"]),
      // The spec recommends this exact shape for a parameterless tool.
      inputSchema: z.object({}).strict(),
      annotations: list.annotations,
    },
    async () => {
      try {
        return ok(
          await getClient().get<Record<string, unknown>>("/hotels/monitors"),
        );
      } catch (error) {
        return fail(error);
      }
    },
  );

  // ── History ──────────────────────────────────────────────────────────────
  const history = tool("ktemia_get_hotel_price_history");
  server.registerTool(
    history.name,
    {
      title: history.title,
      description: describe(history.name, ["quotaNote"]),
      inputSchema: z.object({
        monitorId: monitorId().describe(param(history.name, "monitorId")),
        since: z.string().optional().describe(param(history.name, "since")),
        until: z.string().optional().describe(param(history.name, "until")),
      }).strict(),
      annotations: history.annotations,
    },
    async ({
      monitorId: id,
      since,
      until,
    }: {
      monitorId: string;
      since?: string;
      until?: string;
    }) => {
      try {
        return ok(
          await getClient().get<Record<string, unknown>>(
            `/hotels/monitors/${id}/history`,
            compact({ since, until }),
          ),
        );
      } catch (error) {
        return fail(error);
      }
    },
  );

  // ── Update ───────────────────────────────────────────────────────────────
  const update = tool("ktemia_update_hotel_monitor");
  server.registerTool(
    update.name,
    {
      title: update.title,
      description: describe(update.name, [
        "monitorNote",
        "monitorCostNote",
        "quotaNote",
      ]),
      inputSchema: z.object({
        monitorId: monitorId().describe(param(update.name, "monitorId")),
        label: z
          .string()
          .max(80)
          .optional()
          .describe(param(update.name, "label")),
        status: z
          .enum(values("monitorStatus"))
          .optional()
          .describe(param(update.name, "status")),
        checksPerDay: checksPerDay()
          .optional()
          .describe(param(update.name, "checksPerDay")),
        targetPrice: z
          .number()
          .positive()
          .optional()
          .describe(param(update.name, "targetPrice")),
        clearTargetPrice: z
          .boolean()
          .optional()
          .describe(param(update.name, "clearTargetPrice")),
        reportChannel: z
          .enum(values("reportChannel"))
          .optional()
          .describe(param(update.name, "reportChannel")),
        reportCadence: z
          .enum(values("reportCadence"))
          .optional()
          .describe(param(update.name, "reportCadence")),
      }).strict(),
      annotations: update.annotations,
    },
    async (args: Record<string, unknown>) => {
      try {
        const { monitorId: id, ...changes } = args as {
          monitorId: string;
          targetPrice?: number;
          clearTargetPrice?: boolean;
        };

        if (changes.targetPrice !== undefined && changes.clearTargetPrice) {
          throw new KtemiaError({
            code: "INVALID_REQUEST",
            status: 400,
            param: "targetPrice",
            message:
              "Send either targetPrice or clearTargetPrice, not both. No " +
              "target is the absence of one, not a target of zero.",
          });
        }
        if (Object.keys(compact(changes)).length === 0) {
          throw new KtemiaError({
            code: "MISSING_FIELD",
            status: 400,
            message:
              "Nothing to change. Pass at least one of label, status, " +
              "checksPerDay, targetPrice, clearTargetPrice, reportChannel or " +
              "reportCadence. The property and the stay cannot be changed: " +
              "other dates need their own monitor.",
          });
        }

        return ok(
          await getClient().patch<Record<string, unknown>>(
            `/hotels/monitors/${id}`,
            compact(changes),
          ),
        );
      } catch (error) {
        return fail(error);
      }
    },
  );

  // ── Stop ─────────────────────────────────────────────────────────────────
  const stop = tool("ktemia_stop_hotel_monitor");
  server.registerTool(
    stop.name,
    {
      title: stop.title,
      description: describe(stop.name, ["quotaNote"]),
      inputSchema: z.object({
        monitorId: monitorId().describe(param(stop.name, "monitorId")),
      }).strict(),
      annotations: stop.annotations,
    },
    async ({ monitorId: id }: { monitorId: string }) => {
      try {
        return ok(
          await getClient().delete<Record<string, unknown>>(
            `/hotels/monitors/${id}`,
          ),
        );
      } catch (error) {
        return fail(error);
      }
    },
  );
}
