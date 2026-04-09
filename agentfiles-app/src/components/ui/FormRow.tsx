import { createEffect, createUniqueId, type JSX } from "solid-js";

interface FormRowProps {
  children: JSX.Element;
  description?: string;
  errorMessage?: string;
  heading?: boolean;
  inputId: string;
  label: string;
}

export function FormRow(props: FormRowProps) {
  const descriptionId = createUniqueId();
  const errorId = createUniqueId();
  let containerRef: HTMLDivElement | undefined;

  createEffect(() => {
    const control = containerRef?.querySelector<HTMLElement>(`#${props.inputId}`);
    if (!control) {
      return;
    }

    const describedBy = [
      props.description ? descriptionId : "",
      props.errorMessage ? errorId : "",
    ]
      .filter(Boolean)
      .join(" ");

    if (describedBy) {
      control.setAttribute("aria-describedby", describedBy);
    } else {
      control.removeAttribute("aria-describedby");
    }

    if (props.errorMessage) {
      control.setAttribute("aria-invalid", "true");
    } else {
      control.removeAttribute("aria-invalid");
    }
  });

  return (
    <div
      ref={containerRef}
      class={`af-form-row${props.heading ? " af-form-row-heading" : ""}`}
    >
      <div class="af-form-row-copy">
        <label class="af-form-row-label" for={props.inputId}>
          {props.label}
        </label>
        {props.description ? (
          <p id={descriptionId} class="af-form-row-description">
            {props.description}
          </p>
        ) : null}
        {props.errorMessage ? (
          <p id={errorId} class="af-form-row-error">
            {props.errorMessage}
          </p>
        ) : null}
      </div>
      <div class="af-form-row-control">{props.children}</div>
    </div>
  );
}
