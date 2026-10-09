import type { ReactNode } from 'react';

interface PageIntroProps {
  title: string;
  /** One line on what the page is for. */
  description?: ReactNode;
  /** The page's own controls (pickers, refresh, "New"), at the right. */
  actions?: ReactNode;
  /** Notices, summary strip, or tabs that belong directly under the title. */
  children?: ReactNode;
}

/** Title + one-line purpose + the page's controls: the top of every screen's content. */
export function PageIntro({ title, description, actions, children }: PageIntroProps) {
  return (
    <div className="crd-intro">
      <div className="crd-intro__text">
        <h1 className="crd-intro__title">{title}</h1>
        {description && <p className="crd-intro__desc">{description}</p>}
      </div>
      {actions && <div className="crd-intro__actions">{actions}</div>}
      {children && <div className="crd-intro__extra">{children}</div>}
    </div>
  );
}
