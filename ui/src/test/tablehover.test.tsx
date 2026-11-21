import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TableHover } from "../components/TableHover";
import { Table, TableBody, TableCell, TableRow } from "../components/ui/table";

describe("TableHover", () => {
  it("marks the hovered body row and clears it when the pointer leaves", () => {
    const { container } = render(
      <TableHover>
        <Table>
          <TableBody>
            <TableRow><TableCell>First row</TableCell></TableRow>
            <TableRow><TableCell>Second row</TableCell></TableRow>
          </TableBody>
        </Table>
      </TableHover>,
    );
    const first = screen.getByText("First row").closest("tr");
    const second = screen.getByText("Second row").closest("tr");

    fireEvent.mouseOver(screen.getByText("First row"));
    expect(first?.dataset.hoverActive).toBe("true");

    fireEvent.mouseOver(screen.getByText("Second row"));
    expect(first?.dataset.hoverActive).toBeUndefined();
    expect(second?.dataset.hoverActive).toBe("true");

    fireEvent.mouseLeave(container.firstElementChild as Element);
    expect(second?.dataset.hoverActive).toBeUndefined();
  });
});
