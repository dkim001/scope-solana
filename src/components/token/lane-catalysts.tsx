"use client";

import clsx from "clsx";
import { memo, type FocusEvent, type PointerEvent } from "react";
import type { FeedEntry } from "@/components/chart/catalyst-index";
import { LANE_ROW_H, LANE_SQ, TOUCH_LANE, chipLead, laneRows, type LaneSlot } from "@/components/chart/chip-layout";

/**
 * The catalyst lane under the plot (docs/design-v4.md 7.1.3, refined 6.19,
 * v5 words only): each catalyst is named in words ("12 volume spikes"), on an
 * engraved chip that starts on its bar. Neutral faces only: no family colour,
 * keyline or side bar. No index numbers. A label ellipsizes past 160px.
 * Chips that would collide stack onto a second row (the lane grows from 44 to
 * 74px); when even that has no room, the marker is a bare 4px stem in quiet
 * ink, with the full title in its aria-label and tooltip. A row of
 * B/S squares appears while the Large trades layer is on. Positions come from
 * the chart pane's batched relayout; this component only draws and reports
 * intent.
 *
 * In a short chart pane (under 320px tall, the E split; the pane is the
 * `chart` size container) the catalyst row drops to 32px and every marker
 * shows as its stem, so the plot keeps its height.
 *
 * Touch layout (`touch`, every phone): each row is 44px (88 with a stacked
 * row) and every marker is 44px tall; a chip keeps its 26px face, centred in
 * its box by an invisible 9px reach above and below. When the visible markers
 * fit TOUCH_LANE the bare markers are also 44px wide with 8px between
 * neighbours (`sq` 44); a crowded lane keeps the desk's 26px slots so no
 * marker is pushed off its bar. A tap pins, a second tap unpins. The trade
 * row grows to 44px the same way.
 */

/** Row heights, px (the catalyst row is 44, or 74 with a stacked row; 32 in a short pane). */
export const LANE_ROW = LANE_ROW_H;
export const TRADE_ROW = 32;

export type LaneMarker = { entry: FeedEntry; slot: LaneSlot };
export type TradeMarker = {
  id: string;
  at: number;
  side: "buy" | "sell";
  text: string;
};

/**
 * Keyboard focus previews like a hover and its blur ends the preview; a tap or
 * click focus does neither (it would leave the hero scrubbed, or clear a hover
 * the pointer still holds).
 */
export function focusPreview(on: () => void) {
  return (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.matches(":focus-visible")) return;
    e.currentTarget.dataset.kbd = "true";
    on();
  };
}
export function blurPreview(off: () => void) {
  return (e: FocusEvent<HTMLElement>) => {
    if (e.currentTarget.dataset.kbd !== "true") return;
    delete e.currentTarget.dataset.kbd;
    off();
  };
}
/** Marker dim (Moto): siblings fade to .35 over 240ms; hover colours change in 120ms. */
const MARKER_EASE = "transition-[opacity,background-color,box-shadow,color] duration-[var(--dur-state),var(--dur-hover),var(--dur-hover),var(--dur-hover)]";

/**
 * Chip faces, resting and selected. No coloured keyline or side bar (the chip's own edge marks its bar);
 * selection is a brighter face and a neutral ring, so colour on the plot stays for up and down.
 */
const CHIP_REST = "shadow-[var(--mat-well)]";
const CHIP_ON = "shadow-[var(--mat-well),0_0_0_1px_var(--color-line-strong)] bg-(--ov-3)";
/** The bare stem: 4px wide, quiet ink resting, full ink when selected. */
const STEM = "block h-[26px] w-1 rounded-[2px] transition-[background-color] duration-[var(--dur-hover)]";
const stemFill = (on: boolean) => (on ? "var(--color-ink)" : "var(--color-ink-4)");
const FOCUS = "focus-visible:z-[3] focus-visible:shadow-[var(--ring-focus)]";
/** Row tops, px: centred in a 44px lane; 9 and 39 with a stacked row; 3 in a short pane's 32px row. Touch: 9 and 53 (two 44px rows). */
const ROW_TOP = ["top-[9px]", "top-[39px]"] as const;
const ROW_TOP_TOUCH = ["top-[9px]", "top-[53px]"] as const;
/** Touch reach: the 26px face stays, the hit box grows to 44px tall. */
const REACH_Y = "before:absolute before:inset-x-0 before:-inset-y-[9px] before:content-['']";

function CatalystLaneImpl({
  markers,
  trades,
  showCatalysts,
  showTrades,
  activeEntryId,
  pinnedEntryId,
  hoveredTradeId,
  onHover,
  onPin,
  onTradeHover,
  touch = false,
  sq: sqProp,
}: {
  markers: LaneMarker[];
  trades: TradeMarker[];
  showCatalysts: boolean;
  showTrades: boolean;
  /** Entry of the hovered or pinned catalyst */
  activeEntryId: string | null;
  pinnedEntryId: string | null;
  hoveredTradeId: string | null;
  onHover: (e: FeedEntry | null) => void;
  onPin: (e: FeedEntry) => void;
  onTradeHover: (t: TradeMarker | null) => void;
  /** Touch rows: every marker is 44px tall (a crowded lane may still be laid out at the desk's pitch, see `sq`) */
  touch?: boolean;
  /** The slot width the markers were laid out with; defaults to TOUCH_LANE's 44 with `touch`, else the desk's 26 */
  sq?: number;
}) {
  if (!showCatalysts && !showTrades) return null;
  const anyActive = activeEntryId != null || hoveredTradeId != null;
  const rows = laneRows(markers.map((m) => m.slot));
  const sq = sqProp ?? (touch ? TOUCH_LANE.sq : LANE_SQ);
  return (
    <div className="relative mx-1.5 mt-1.5 shrink-0" role="group" aria-label="Catalysts on the chart">
      {showCatalysts ? (
        <div
          className={clsx(
            "relative transition-[height] duration-[var(--dur-state)] ease-[var(--ease-out)] motion-reduce:transition-none",
            rows === 2 ? (touch ? "h-[88px]" : "h-[74px]") : "h-11",
            !touch && "[@container_chart_(max-height:319px)]:h-8",
          )}
        >
          {markers.map(({ entry, slot }) => {
            const selected = entry.id === activeEntryId;
            const pinned = entry.id === pinnedEntryId;
            const dim = anyActive && !selected;
            const common = {
              type: "button" as const,
              "data-entry": entry.id,
              "aria-pressed": pinned,
              "aria-label": entry.title,
              title: entry.title,
              onPointerEnter: (e: PointerEvent<HTMLButtonElement>) => e.pointerType === "mouse" && onHover(entry),
              onPointerLeave: (e: PointerEvent<HTMLButtonElement>) => e.pointerType === "mouse" && onHover(null),
              onFocus: focusPreview(() => onHover(entry)),
              onBlur: blurPreview(() => onHover(null)),
              onClick: () => onPin(entry),
            };
            const place = clsx(
              "absolute",
              touch ? ROW_TOP_TOUCH[slot.row] : clsx(ROW_TOP[slot.row], "[@container_chart_(max-height:319px)]:top-[3px]"),
              selected ? "z-[2]" : "z-[1]",
              dim && "opacity-35",
              MARKER_EASE,
              FOCUS,
            );
            const stem = <span aria-hidden className={STEM} style={{ background: stemFill(selected) }} />;
            if (!slot.chip) {
              return (
                <button
                  key={entry.id}
                  {...common}
                  className={clsx(place, "flex h-[26px] justify-center rounded-[6px]", touch && REACH_Y)}
                  style={{ left: slot.at - sq / 2, width: sq }}
                >
                  {stem}
                </button>
              );
            }
            const shown = slot.maxW - chipLead(sq);
            return (
              <button
                key={entry.id}
                {...common}
                className={clsx(
                  "wchip plate px-2",
                  place,
                  selected ? clsx(CHIP_ON, "text-ink") : clsx(CHIP_REST, "text-ink-2"),
                  touch
                    ? clsx("h-[26px] rounded-[6px]", REACH_Y)
                    : clsx(
                        // Short pane (the E split): no chip face, just the stem, centred on the bar in a 26px hit box.
                        "[@container_chart_(max-height:319px)]:w-[26px] [@container_chart_(max-height:319px)]:justify-center [@container_chart_(max-height:319px)]:bg-transparent [@container_chart_(max-height:319px)]:px-0 [@container_chart_(max-height:319px)]:shadow-none",
                        slot.flip ? "[@container_chart_(max-height:319px)]:translate-x-[12px]" : "[@container_chart_(max-height:319px)]:-translate-x-[12px]",
                      ),
                )}
                style={{
                  ...(slot.flip ? { right: `calc(100% - ${slot.at + 1}px)` } : { left: slot.at - 1 }),
                  maxWidth: Math.max(LANE_SQ, shown),
                }}
              >
                <span className={clsx("min-w-0 max-w-[160px] truncate", !touch && "[@container_chart_(max-height:319px)]:hidden")}>{entry.label}</span>
                {touch ? null : <span className={clsx("hidden", "[@container_chart_(max-height:319px)]:block")}>{stem}</span>}
              </button>
            );
          })}
        </div>
      ) : null}
      {showTrades ? (
        <div className={touch ? "relative h-11" : "relative h-8"}>
          {trades.map((t) => {
            const color = t.side === "buy" ? "var(--color-up)" : "var(--color-down)";
            const on = t.id === hoveredTradeId;
            return (
              <button
                key={t.id}
                type="button"
                aria-label={t.text}
                className={clsx(
                  "absolute z-[1] flex h-[22px] w-[22px] items-center justify-center rounded-[6px] bg-well font-mono text-[13px] leading-none font-semibold",
                  // Touch: the 22px square stays, its hit box reaches 11px out on every side (44x44).
                  touch ? "top-[11px] before:absolute before:-inset-[11px] before:content-['']" : "top-[5px]",
                  // The letter carries the side's colour; the face stays neutral (no accent edge).
                  on ? CHIP_ON : CHIP_REST,
                  anyActive && !on && "opacity-35",
                  MARKER_EASE,
                  FOCUS,
                )}
                style={{ left: t.at - 11, color }}
                onPointerEnter={(e) => e.pointerType === "mouse" && onTradeHover(t)}
                onPointerLeave={(e) => e.pointerType === "mouse" && onTradeHover(null)}
                onFocus={focusPreview(() => onTradeHover(t))}
                onBlur={blurPreview(() => onTradeHover(null))}
                onClick={() => onTradeHover(on ? null : t)}
              >
                {t.side === "buy" ? "B" : "S"}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export const CatalystLane = memo(CatalystLaneImpl);
