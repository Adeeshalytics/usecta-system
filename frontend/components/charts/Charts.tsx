"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";

// The chart library is as big as the rest of a page put together, so it is
// loaded next to the page instead of before it. Each chart keeps its space
// while loading, so nothing jumps.
const plots = () => import("./Plots");
const space = (height: number) => () => <div style={{ height }} aria-hidden="true" />;

/** Start loading the charts now, while the page's data is still on its way. */
export function useChartsSoon() {
  useEffect(() => {
    plots().catch(() => {}); // offline: tried again when the chart is shown
  }, []);
}

export const FluctuationPlot = dynamic(() => plots().then((m) => m.FluctuationPlot), { ssr: false, loading: space(260) });
export const PriceTrendPlot = dynamic(() => plots().then((m) => m.PriceTrendPlot), { ssr: false, loading: space(320) });
export const OutcomePlot = dynamic(() => plots().then((m) => m.OutcomePlot), { ssr: false, loading: space(220) });
export const MonthPlot = dynamic(() => plots().then((m) => m.MonthPlot), { ssr: false, loading: space(210) });
