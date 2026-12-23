import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "@/App";

describe("App", () => {
  beforeEach(() => {
    render(<App />);
  });
  afterEach(cleanup);

  it("opens on AI Chat", () => {
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "AI Chat",
    );
    expect(
      screen
        .getByRole("button", { name: "AI Chat" })
        .getAttribute("aria-current"),
    ).toBe("page");
  });

  it.each([
    ["Notes", "Notes"],
    ["Documents", "Document Reading"],
  ])("opens %s from the navigation", async (label, heading) => {
    await userEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(heading);
  });

  it("keeps typed text when switching screens", async () => {
    await userEvent.type(screen.getByLabelText("Message"), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Notes" }));
    await userEvent.click(screen.getByRole("button", { name: "AI Chat" }));
    expect(screen.getByLabelText<HTMLTextAreaElement>("Message").value).toBe(
      "hello",
    );
  });

  it.each([
    ["AI Chat", "Send"],
    ["Notes", "Save note"],
    ["Documents", "Choose a file"],
  ])("disables the unfinished action on %s", async (label, action) => {
    await userEvent.click(screen.getByRole("button", { name: label }));
    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: action,
      description: /^Not available yet\./,
    });
    expect(button.disabled).toBe(true);
  });
});
