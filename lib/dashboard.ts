import { z } from "zod";

export const dashboardStatsSchema = z.object({
  total_reports: z.number().int().nonnegative(),
  lost_count: z.number().int().nonnegative(),
  found_count: z.number().int().nonnegative(),
  returned_count: z.number().int().nonnegative(),
  recovery_rate: z.number().nonnegative(),
  avg_hours_to_return: z.number().nonnegative().nullable(),
  by_category: z.array(
    z.object({
      category: z.string(),
      count: z.number().int().nonnegative(),
    })
  ),
  status_funnel: z.array(
    z.object({
      status: z.string(),
      count: z.number().int().nonnegative(),
    })
  ),
  match_score_bands: z.object({
    band_50_79: z.number().int().nonnegative(),
    band_80_100: z.number().int().nonnegative(),
  }),
  verification_pass_rate: z.number().nonnegative().nullable(),
  hotspots: z.array(
    z.object({
      lat: z.number(),
      lng: z.number(),
      count: z.number().int().positive(),
    })
  ),
});

export type DashboardStats = z.infer<typeof dashboardStatsSchema>;
