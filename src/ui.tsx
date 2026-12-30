import { useRef, useEffect, type ComponentProps, type ReactNode } from "react";
type Content = { children: ReactNode };
export function Button(props: ComponentProps<"button">) {
  return <button type="button" className="product-button" {...props} />;
}
export function Card({ children }: Content) {
  return <section className="surface">{children}</section>;
}
export function Field({
  label,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="field">
      {label}
      <input {...props} />
    </label>
  );
}
export function Dialog({
  title,
  close,
  children,
}: Content & { title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    ref.current?.showModal();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <h2>{title}</h2>
      {children}
      <Button onClick={close}>Cancel</Button>
    </dialog>
  );
}
export function Navigation({ children }: Content) {
  return (
    <div
      role="navigation"
      aria-label="Project navigation"
      className="project-nav"
    >
      {children}
    </div>
  );
}
export function Tabs({
  labels,
  value,
  choose,
}: {
  labels: string[];
  value: string;
  choose: (s: string) => void;
}) {
  return (
    <div className="switches" role="group" aria-label="Project filter">
      {labels.map((x) => (
        <Button key={x} aria-pressed={value === x} onClick={() => choose(x)}>
          {x}
        </Button>
      ))}
    </div>
  );
}
export function Table({ columns, children }: Content & { columns: string[] }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {columns.map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Badge({ children }: Content) {
  return <span className="state-label">{children}</span>;
}
export function Progress({ value }: { value: number }) {
  return (
    <span>
      <progress aria-label="Development progress" value={value} max={100} />{" "}
      {value}%
    </span>
  );
}
export function Alert({ children }: Content) {
  return (
    <p role="status" className="advisory">
      {children}
    </p>
  );
}
export function ErrorMessage({ children }: Content) {
  return (
    <p className="warn" role="alert">
      {children}
    </p>
  );
}
export function Skeleton({ children }: Content) {
  return (
    <div className="waiting" role="status">
      {children}
      <progress aria-label="Working" />
    </div>
  );
}
export function Empty({ children }: Content) {
  return <p className="empty-note">{children}</p>;
}
export function Tip({ text }: { text: string }) {
  return (
    <span className="tip" tabIndex={0} aria-label={text}>
      ?<span role="tooltip">{text}</span>
    </span>
  );
}
