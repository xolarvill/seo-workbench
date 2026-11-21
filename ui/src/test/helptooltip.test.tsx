import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HelpTooltip } from "../components/HelpTooltip";

describe("HelpTooltip", () => {
  it("renders an accessible trigger with labelled tooltip content", async () => {
    render(<HelpTooltip label="CTR benchmark">Internal benchmark.</HelpTooltip>);
    const trigger = screen.getByLabelText("Help: CTR benchmark");
    expect(trigger.getAttribute("role")).toBe("img");
    fireEvent.focus(trigger);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent).toBe("Internal benchmark.");
    expect(trigger.getAttribute("aria-describedby")).toBe(tooltip.id);
  });

  it("keeps long-form help structured with a lead-in and list", async () => {
    render(<HelpTooltip label="Regimes"><><strong>Comparability guard.</strong><ul><li>Records changes that alter what a metric means.</li><li>A break makes the window incomparable.</li></ul></></HelpTooltip>);
    fireEvent.focus(screen.getByLabelText("Help: Regimes"));
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.querySelector("strong")?.textContent).toBe("Comparability guard.");
    expect(tooltip.querySelectorAll("li").length).toBe(2);
  });

  it("supports right-aligned bubbles for edge triggers", () => {
    render(<HelpTooltip label="Refresh analysis" align="right">Rebuilds this view from local evidence.</HelpTooltip>);
    expect(screen.getByLabelText("Help: Refresh analysis").getAttribute("class")).toContain("helpTooltipRight");
  });

  it("supports centered bubbles for card headings", () => {
    render(<HelpTooltip label="Click change decomposition" align="center">Explains the change.</HelpTooltip>);
    expect(screen.getByLabelText("Help: Click change decomposition").getAttribute("class")).toContain("helpTooltipCenter");
  });

  it("follows the pointer with a 12px offset while open", async () => {
    render(<HelpTooltip label="Pointer follow">Stays near the cursor.</HelpTooltip>);
    const trigger = screen.getByLabelText("Help: Pointer follow");
    fireEvent.mouseEnter(trigger, { clientX: 200, clientY: 160 });
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.style.left).toBe("212px");
    expect(tooltip.style.top).toBe("172px");
    fireEvent.mouseMove(trigger, { clientX: 90, clientY: 70 });
    expect(tooltip.style.left).toBe("102px");
    expect(tooltip.style.top).toBe("82px");
  });

  it("closes on pointer leave and on Escape", async () => {
    render(<HelpTooltip label="Dismiss">Closes cleanly.</HelpTooltip>);
    const trigger = screen.getByLabelText("Help: Dismiss");
    fireEvent.mouseEnter(trigger, { clientX: 120, clientY: 120 });
    await screen.findByRole("tooltip");
    fireEvent.mouseLeave(trigger);
    expect(trigger.getAttribute("aria-describedby")).toBeNull();

    fireEvent.focus(trigger);
    await screen.findByRole("tooltip");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger.getAttribute("aria-describedby")).toBeNull();
  });
});
