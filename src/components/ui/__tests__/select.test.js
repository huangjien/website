import { render, screen, fireEvent } from "@testing-library/react";
import { Select, SelectItem } from "../select";

describe("select ui", () => {
  it("renders label and select control", () => {
    render(<Select label='Category' />);

    expect(screen.getByTestId("select-label")).toHaveTextContent("Category");
    expect(screen.getByTestId("select")).toBeInTheDocument();
  });

  it("omits the label when not provided", () => {
    render(<Select />);

    expect(screen.queryByTestId("select-label")).not.toBeInTheDocument();
  });

  it("merges wrapper className", () => {
    render(<Select className='w-40 extra-gap' />);

    const wrapper = screen.getByTestId("select-wrapper");
    expect(wrapper).toHaveClass("gap-2");
    expect(wrapper).toHaveClass("extra-gap");
  });

  it("uses the first selected key as the value", () => {
    render(
      <Select selectedKeys={["tech"]}>
        <SelectItem value='tech'>Tech</SelectItem>
      </Select>,
    );

    expect(screen.getByTestId("select")).toHaveValue("tech");
  });

  it("shows the first option when nothing is selected and no placeholder", () => {
    render(
      <Select>
        <SelectItem value='tech'>Tech</SelectItem>
      </Select>,
    );

    // value="" matches no option, so the DOM falls back to the first one.
    expect(screen.getByTestId("select")).toHaveValue("tech");
  });

  it("renders a disabled placeholder option", () => {
    render(
      <Select placeholder='Pick one'>
        <SelectItem value='tech'>Tech</SelectItem>
      </Select>,
    );

    const placeholder = screen.getByRole("option", { name: "Pick one" });
    expect(placeholder).toBeDisabled();
    expect(placeholder).toHaveValue("");
  });

  it("notifies with a Set on change", () => {
    const onSelectionChange = jest.fn();
    render(
      <Select selectedKeys={["tech"]} onSelectionChange={onSelectionChange}>
        <SelectItem value='tech'>Tech</SelectItem>
        <SelectItem value='life'>Life</SelectItem>
      </Select>,
    );

    fireEvent.change(screen.getByTestId("select"), {
      target: { value: "life" },
    });

    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(new Set(["life"]));
  });

  it("does not crash on change without a handler", () => {
    render(
      <Select selectedKeys={["tech"]}>
        <SelectItem value='tech'>Tech</SelectItem>
      </Select>,
    );

    fireEvent.change(screen.getByTestId("select"), {
      target: { value: "tech" },
    });
  });

  it("renders SelectItem as an option with its value", () => {
    render(
      <Select>
        <SelectItem value='tech'>Tech</SelectItem>
      </Select>,
    );

    const item = screen.getByTestId("select-item");
    expect(item).toHaveTextContent("Tech");
    expect(item).toHaveValue("tech");
  });
});
