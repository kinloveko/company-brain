import type { ReactNode } from "react";

interface Props {
  title: string;
  children: ReactNode;
  className?: string;
}

export function PanelShell({ title, children, className }: Props) {
  const cls = className !== undefined ? `panel ${className}` : "panel";
  return (
    <section className={cls}>
      <h3 className="panel-title">{title}</h3>
      <div className="panel-body">{children}</div>
    </section>
  );
}
